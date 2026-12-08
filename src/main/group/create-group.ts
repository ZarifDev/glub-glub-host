import type { CreateGroupRequest, GroupInvite, WorldRepo, WorldRepoChoice } from '../../shared/contract'
import { gitBlobSha } from '../github/git-blob-sha'
import { createOrphanCommit, createTree } from '../github/git-data'
import { GitHubClient, GitHubError } from '../github/github-client'
import { fetchRepoSummary, toRepoSummary, type RepoResponse, type RepoSummary } from '../github/repo-summary'
import { isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { inMemoryFile, listLocalFiles } from '../session/local-files'
import { pushFiles } from '../session/world-sync'
import { LOCK_BRANCH, SETTINGS_FILE, WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const HTTP_UNPROCESSABLE = 422
const REPOS_PER_PAGE = 100
const NEW_REPO_DESCRIPTION = 'Mundo do MineServer'
const NO_ACCESS_MESSAGE = 'Você ainda não tem acesso a esse grupo'
const PRIVATE_REQUIRED_MESSAGE = 'O repositório do mundo precisa ser privado'

/** Members need push to host; a public repo would expose the world and the Radmin invite. */
export function assertUsableGroupRepo(summary: RepoSummary | undefined): void {
  if (!summary || !summary.canPush) throw new Error(NO_ACCESS_MESSAGE)
  if (!summary.isPrivate) throw new Error(PRIVATE_REQUIRED_MESSAGE)
}

export async function verifyGroupAccess(invite: GroupInvite, token: string): Promise<void> {
  assertUsableGroupRepo(await fetchRepoSummary(GitHubClient.forRepo(invite, token)))
}

export async function listWorldRepos(token: string): Promise<WorldRepo[]> {
  const client = new GitHubClient(token)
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

async function createWorldRepo(name: string, token: string): Promise<RepoSummary> {
  try {
    const repo = await new GitHubClient(token).requestJson<RepoResponse>('POST', '/user/repos', {
      name,
      private: true,
      auto_init: false,
      description: NEW_REPO_DESCRIPTION
    })
    return toRepoSummary(repo)
  } catch (error) {
    if (error instanceof GitHubError && error.status === HTTP_UNPROCESSABLE) {
      throw new Error('Já existe um repositório com esse nome', { cause: error })
    }
    throw error
  }
}

async function confirmOwnedWorldRepo(repo: WorldRepo, token: string): Promise<RepoSummary> {
  const summary = await fetchRepoSummary(GitHubClient.forRepo({ owner: repo.owner, repo: repo.name }, token))
  if (!summary) throw new Error('Repositório não encontrado')
  if (!summary.isPrivate) throw new Error(PRIVATE_REQUIRED_MESSAGE)
  if (!summary.isAdmin) throw new Error('Você precisa ser dono do repositório')
  return summary
}

const resolveWorldRepo = (choice: WorldRepoChoice, token: string): Promise<RepoSummary> =>
  choice.mode === 'new' ? createWorldRepo(choice.name, token) : confirmOwnedWorldRepo(choice.repo, token)

// Git Data needs at least one commit, so the settings file goes in first through the Contents API.
async function writeSettings(client: GitHubClient, content: Buffer): Promise<void> {
  const location = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
  const current = await readRepoFile(client, location)
  await writeRepoFile(client, { ...location, content, sha: current?.sha, message: 'Configuração do grupo' })
}

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
async function createLockBranch(client: GitHubClient, settingsContent: Buffer): Promise<void> {
  const treeSha = await createTree(client, [{ path: SETTINGS_FILE, sha: gitBlobSha(settingsContent) }])
  const commitSha = await createOrphanCommit(client, treeSha, 'Trava do servidor')
  try {
    await client.requestJson('POST', '/git/refs', { ref: `refs/heads/${LOCK_BRANCH}`, sha: commitSha })
  } catch (error) {
    if (isWriteConflict(error)) return
    throw error
  }
}

async function importWorld(client: GitHubClient, worldFolder: string, settingsContent: Buffer): Promise<void> {
  const files = await listLocalFiles(worldFolder, `${WORLD_FOLDER}/`)
  files.set(SETTINGS_FILE, inMemoryFile(settingsContent))
  await pushFiles(client, files, 'Mundo importado')
}

/** Without an import only the settings change, so recreating a group over an old repo keeps its world. */
export async function createGroup(request: CreateGroupRequest, token: string): Promise<GroupInvite> {
  const repo = await resolveWorldRepo(request.repo, token)
  const client = GitHubClient.forRepo({ owner: repo.owner, repo: repo.name }, token)
  const settingsContent = Buffer.from(`${JSON.stringify(request.settings, null, 2)}\n`)
  await writeSettings(client, settingsContent)
  if (request.importWorldFrom) await importWorld(client, request.importWorldFrom, settingsContent)
  await createLockBranch(client, settingsContent)
  return {
    owner: repo.owner,
    repo: repo.name,
    radminNetwork: request.radminNetwork,
    radminPassword: request.radminPassword
  }
}
