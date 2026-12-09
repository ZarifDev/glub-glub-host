import type { CreateGroupRequest, Group, GroupSettings, WorldRepo, WorldRepoChoice } from '../../shared/contract'
import { gitBlobSha } from '../github/git-blob-sha'
import { createBranch, createOrphanCommit, createTree, readBranchHead, readCommitTree } from '../github/git-data'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { readRepoFile, writeRepoFile } from '../github/repo-file'
import { fetchRepoSummary, toRepoSummary, type RepoResponse } from '../github/repo-summary'
import { isLockHeld, readLock } from '../session/host-lease'
import { HashCache } from '../sync/hash-cache'
import { inMemoryFile, listLocalFiles } from '../sync/local-files'
import { pushFiles, type SyncListener } from '../sync/world-sync'
import {
  encodeGroupSettings,
  LOCK_BRANCH,
  readGroupSettings,
  SETTINGS_FILE,
  SETTINGS_LOCATION,
  WORLD_BRANCH,
  WORLD_FOLDER
} from './repo-layout'

const REPOS_PER_PAGE = 100
const FIRST_NAME_SUFFIX = 2
const NEW_REPO_DESCRIPTION = 'Mundo do Glub Glub Host'
const SETTINGS_COMMIT_MESSAGE = 'Configuração do grupo'
const LOCK_COMMIT_MESSAGE = 'Trava do servidor'
const IMPORT_COMMIT_MESSAGE = 'Mundo importado'
const NOT_FOUND_MESSAGE = 'Repositório não encontrado'
const PRIVATE_REQUIRED_MESSAGE = 'O repositório precisa ser privado'
const ADMIN_REQUIRED_MESSAGE = 'Você precisa ser dono do repositório'
const HOST_ACTIVE_MESSAGE = 'Alguém está jogando nesse mundo'
const WORLD_EXISTS_MESSAGE = 'Esse repositório já tem um mundo'
const SETTINGS_MISSING_MESSAGE = 'Configuração do grupo não encontrada'

const IMPORT_LISTENER: SyncListener = {
  onProgress: () => undefined,
  onRateLimitWait: () => console.info('Importação aguardando o GitHub')
}

const repoNameCandidate = (name: string, attempt: number): string =>
  attempt < FIRST_NAME_SUFFIX ? name : `${name}-${attempt}`

/** The first of name, name-2, name-3… that is still free. */
export async function pickFreeRepoName(name: string, isTaken: (candidate: string) => Promise<boolean>): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const candidate = repoNameCandidate(name, attempt)
    if (!(await isTaken(candidate))) return candidate
  }
}

export async function listWorldRepos(credentials: GitHubCredentials): Promise<WorldRepo[]> {
  const client = new GitHubClient(credentials)
  const repos: WorldRepo[] = []
  for (let page = 1; ; page++) {
    const batch = await client.requestJson<RepoResponse[]>(
      'GET',
      `/user/repos?visibility=private&affiliation=owner&per_page=${REPOS_PER_PAGE}&page=${page}`
    )
    for (const summary of batch.map(toRepoSummary)) {
      if (summary.isPrivate && summary.isAdmin) repos.push({ owner: summary.owner, name: summary.name })
    }
    if (batch.length < REPOS_PER_PAGE) return repos
  }
}

async function createWorldRepo(name: string, login: string, credentials: GitHubCredentials): Promise<WorldRepo> {
  const freeName = await pickFreeRepoName(name, async (candidate) =>
    (await fetchRepoSummary(GitHubClient.forRepo({ owner: login, name: candidate }, credentials))) !== undefined
  )
  const repo = await new GitHubClient(credentials).requestJson<RepoResponse>('POST', '/user/repos', {
    body: { name: freeName, private: true, auto_init: false, description: NEW_REPO_DESCRIPTION }
  })
  return { owner: repo.owner.login, name: repo.name }
}

async function confirmOwnedWorldRepo(repo: WorldRepo, credentials: GitHubCredentials): Promise<WorldRepo> {
  const summary = await fetchRepoSummary(GitHubClient.forRepo(repo, credentials))
  if (!summary) throw new Error(NOT_FOUND_MESSAGE)
  if (!summary.isPrivate) throw new Error(PRIVATE_REQUIRED_MESSAGE)
  if (!summary.isAdmin) throw new Error(ADMIN_REQUIRED_MESSAGE)
  return { owner: summary.owner, name: summary.name }
}

const resolveWorldRepo = (choice: WorldRepoChoice, login: string, credentials: GitHubCredentials): Promise<WorldRepo> =>
  choice.mode === 'new' ? createWorldRepo(choice.name, login, credentials) : confirmOwnedWorldRepo(choice.repo, credentials)

export async function assertNoActiveHost(client: GitHubClient): Promise<void> {
  const lock = (await readLock(client))?.lock
  if (lock && isLockHeld(lock, client.serverNow())) throw new Error(HOST_ACTIVE_MESSAGE)
}

async function assertNoWorld(client: GitHubClient, signal: AbortSignal): Promise<void> {
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  const { blobs } = await readCommitTree(client, head, signal)
  if ([...blobs.keys()].some((path) => path.startsWith(`${WORLD_FOLDER}/`))) throw new Error(WORLD_EXISTS_MESSAGE)
}

// Git Data needs at least one commit, so the settings file goes in first through the Contents API.
async function writeSettings(client: GitHubClient, content: Buffer): Promise<void> {
  const current = await readRepoFile(client, SETTINGS_LOCATION)
  await writeRepoFile(client, { ...SETTINGS_LOCATION, content, sha: current?.sha, message: SETTINGS_COMMIT_MESSAGE })
}

export async function updateGroupRadmin(
  repo: WorldRepo,
  radmin: Pick<GroupSettings, 'radminNetwork' | 'radminPassword'>,
  credentials: GitHubCredentials
): Promise<void> {
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const current = await readGroupSettings(client)
  if (!current) throw new Error(SETTINGS_MISSING_MESSAGE)
  await writeSettings(client, encodeGroupSettings({ ...current, ...radmin }))
}

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
async function createLockBranch(client: GitHubClient, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  if (await readBranchHead(client, LOCK_BRANCH, signal)) return
  const treeSha = await createTree(client, [{ path: SETTINGS_FILE, sha: gitBlobSha(settingsContent) }], undefined, signal)
  await createBranch(client, LOCK_BRANCH, await createOrphanCommit(client, treeSha, LOCK_COMMIT_MESSAGE, signal), signal)
}

export async function importWorld(client: GitHubClient, worldFolder: string, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  const files = await listLocalFiles(worldFolder, `${WORLD_FOLDER}/`)
  files.set(SETTINGS_FILE, inMemoryFile(settingsContent))
  const baseCommit = await readBranchHead(client, WORLD_BRANCH, signal)
  const cache = new HashCache()
  await pushFiles({ client, files, cache, baseCommit, message: IMPORT_COMMIT_MESSAGE, listener: IMPORT_LISTENER, signal })
}

/** Without an import only the settings change, so recreating a group over an old repo keeps its world. */
export async function createGroup(request: CreateGroupRequest, login: string, credentials: GitHubCredentials): Promise<Group> {
  // Group creation has no cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  const repo = await resolveWorldRepo(request.repo, login, credentials)
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  if (request.importWorldFrom) await assertNoWorld(client, signal)
  const { minecraftVersion, radminNetwork, radminPassword } = request
  const settings: GroupSettings = { minecraftVersion, radminNetwork, radminPassword }
  const settingsContent = encodeGroupSettings(settings)
  await writeSettings(client, settingsContent)
  if (request.importWorldFrom) await importWorld(client, request.importWorldFrom, settingsContent, signal)
  await createLockBranch(client, settingsContent, signal)
  return { ...repo, radminNetwork, radminPassword }
}
