import type { WorldRepo, WorldRepoChoice } from '../../shared/contract'
import type { GroupStorage } from '../group-storage/group-storage'
import { LOCK_BRANCH, SETTINGS_FILE } from '../group/repo-layout'
import { pickFreeName } from '../storage/pick-free-name'
import { GitHubClient, type GitHubCredentials } from './client'
import { gitBlobSha } from './git-blob-sha'
import { fetchRepoSummary, toRepoSummary, type RepoResponse } from './repo-summary'

const REPOS_PER_PAGE = 100
const NEW_REPO_DESCRIPTION = 'Mundo do Glub Glub Host'
const LOCK_COMMIT_MESSAGE = 'Trava do servidor'
const NOT_FOUND_MESSAGE = 'Repositório não encontrado'
const PRIVATE_REQUIRED_MESSAGE = 'O repositório precisa ser privado'
const ADMIN_REQUIRED_MESSAGE = 'Você precisa ser dono do repositório'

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

export const resolveWorldRepo = (choice: WorldRepoChoice, login: string, credentials: GitHubCredentials): Promise<WorldRepo> =>
  choice.mode === 'new' ? createWorldRepo(choice.name, login, credentials) : confirmOwnedWorldRepo(choice.repo, credentials)

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
export async function createLockBranch(storage: GroupStorage, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  if (await storage.readHead(LOCK_BRANCH, signal)) return
  const blob = { sha: gitBlobSha(settingsContent), size: settingsContent.length }
  await storage.commit({ branch: LOCK_BRANCH, baseCommit: undefined, changes: [{ path: SETTINGS_FILE, blob }], message: LOCK_COMMIT_MESSAGE, signal })
}
