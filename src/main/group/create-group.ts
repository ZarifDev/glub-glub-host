import type { CreateGroupRequest, Group, GroupSettings, WorldRepo, WorldRepoChoice } from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS, LIGHTWEIGHT_DISTANCES } from '../../shared/initial-states'
import { gitBlobSha } from '../github/git-blob-sha'
import { createBranch, createOrphanCommit, createTree, readBranchHead, readCommitTree } from '../github/git-data'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { fetchRepoSummary, toRepoSummary, type RepoResponse } from '../github/repo-summary'
import { assertNoActiveHost } from '../session/host-lease'
import { pickFreeName } from '../storage/pick-free-name'
import { encodeGroupSettings, readGroupSettings, withWorldVersion, writeGroupSettings } from './group-settings'
import { importWorld } from './import-world'
import { assertIsWorldFolder } from '../world/world-files'
import { LOCK_BRANCH, SETTINGS_FILE, WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const REPOS_PER_PAGE = 100
const NEW_REPO_DESCRIPTION = 'Mundo do Glub Glub Host'
const LOCK_COMMIT_MESSAGE = 'Trava do servidor'
const NOT_FOUND_MESSAGE = 'Repositório não encontrado'
const PRIVATE_REQUIRED_MESSAGE = 'O repositório precisa ser privado'
const ADMIN_REQUIRED_MESSAGE = 'Você precisa ser dono do repositório'
const WORLD_EXISTS_MESSAGE = 'Esse repositório já tem um mundo'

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
  const freeName = await pickFreeName(name, async (candidate) =>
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

async function assertNoWorld(client: GitHubClient, signal: AbortSignal): Promise<void> {
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  const { blobs } = await readCommitTree(client, head, signal)
  if ([...blobs.keys()].some((path) => path.startsWith(`${WORLD_FOLDER}/`))) throw new Error(WORLD_EXISTS_MESSAGE)
}

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
async function createLockBranch(client: GitHubClient, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  if (await readBranchHead(client, LOCK_BRANCH, signal)) return
  const treeSha = await createTree(client, [{ path: SETTINGS_FILE, sha: gitBlobSha(settingsContent) }], undefined, signal)
  await createBranch(client, LOCK_BRANCH, await createOrphanCommit(client, treeSha, LOCK_COMMIT_MESSAGE, signal), signal)
}

/** Without an import only the settings change, so recreating a group over an old repo keeps its world. */
export async function createGroup(request: CreateGroupRequest, login: string, credentials: GitHubCredentials): Promise<Group> {
  // Group creation has no cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  // Checked before the repository exists, so a wrong folder leaves nothing half-created.
  if (request.importWorldFrom) await assertIsWorldFolder(request.importWorldFrom)
  const repo = await resolveWorldRepo(request.repo, login, credentials)
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  if (request.importWorldFrom) await assertNoWorld(client, signal)
  const { minecraftVersion, radminNetwork, radminPassword } = request
  const previous = request.repo.mode === 'existing' ? await readGroupSettings(client) : undefined
  const serverOptions = previous ? previous.serverOptions : { ...DEFAULT_SERVER_OPTIONS, ...LIGHTWEIGHT_DISTANCES }
  const chosen: GroupSettings = { minecraftVersion, ...previous, radminNetwork, radminPassword, serverOptions }
  const settings = request.importWorldFrom ? await withWorldVersion(chosen, request.importWorldFrom) : chosen
  const settingsContent = encodeGroupSettings(settings)
  const settingsCommit = await writeGroupSettings(client, settingsContent)
  if (request.importWorldFrom) await importWorld(client, request.importWorldFrom, settingsContent, settingsCommit, signal)
  await createLockBranch(client, settingsContent, signal)
  return { ...repo, radminNetwork, radminPassword }
}
