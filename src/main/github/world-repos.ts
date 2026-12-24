import type { WorldRepo } from '../../shared/contract'
import type { GroupStorage } from '../group-storage/group-storage'
import { LOCK_BRANCH, SETTINGS_FILE } from '../group/repo-layout'
import { pickFreeName } from '../storage/pick-free-name'
import { GitHubClient, type GitHubCredentials } from './client'
import { gitBlobSha } from './git-blob-sha'
import { fetchRepoSummary, type RepoResponse } from './repo-summary'

/** Also what tells an invitation to a group from any other. */
export const GROUP_REPO_DESCRIPTION = 'Mundo do Glub Glub Host'
const FALLBACK_REPO_NAME = 'servidor'
// GitHub takes 100; the rest is for the number of a repeated name.
const MAX_REPO_NAME_LENGTH = 90
const LOCK_COMMIT_MESSAGE = 'Trava do servidor'

/** GitHub changes the name by itself, and then one that looked free may be taken. */
export function toRepoName(name: string): string {
  const safe = name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w.-]+/g, '-').slice(0, MAX_REPO_NAME_LENGTH).replace(/\.git$/i, '')
  return /\w/.test(safe) ? safe : FALLBACK_REPO_NAME
}

export async function createWorldRepo(name: string, login: string, credentials: GitHubCredentials): Promise<WorldRepo> {
  const freeName = await pickFreeName(toRepoName(name), async (candidate) =>
    (await fetchRepoSummary(GitHubClient.forRepo({ owner: login, name: candidate }, credentials))) !== undefined
  )
  const repo = await new GitHubClient(credentials).requestJson<RepoResponse>('POST', '/user/repos', {
    body: { name: freeName, private: true, auto_init: false, description: GROUP_REPO_DESCRIPTION }
  })
  return { owner: repo.owner.login, name: repo.name }
}

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
export async function createLockBranch(storage: GroupStorage, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  if (await storage.readHead(LOCK_BRANCH, signal)) return
  const blob = { sha: gitBlobSha(settingsContent), size: settingsContent.length }
  await storage.commit({ branch: LOCK_BRANCH, baseCommit: undefined, changes: [{ path: SETTINGS_FILE, blob }], message: LOCK_COMMIT_MESSAGE, signal })
}
