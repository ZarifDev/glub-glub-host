import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { createOrphanCommit, createTree, moveBranch, readBranchHead, readCommitTree, type TreeChange } from '../github/git-data'
import { assertNoActiveHost } from '../session/host-lease'
import { assertIsWorldFolder } from '../world/world-files'
import { backUpWorldBranch } from './backup-branches'
import { encodeGroupSettings, requireGroupSettings, withWorldVersion } from './group-settings'
import { importWorld } from './import-world'
import { WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const DELETE_COMMIT_MESSAGE = 'Mundo apagado'

/** The previous world stays reachable in a backup branch, since the world branch is rewritten from scratch. */
export async function replaceWorld(repo: WorldRepo, folder: string, credentials: GitHubCredentials, backupLimit: number): Promise<void> {
  await assertIsWorldFolder(folder)
  // No cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const settings = await withWorldVersion(await requireGroupSettings(client), folder)
  await backUpWorldBranch(client, backupLimit, signal)
  const baseCommit = await readBranchHead(client, WORLD_BRANCH, signal)
  await importWorld(client, folder, encodeGroupSettings(settings), baseCommit, signal)
}

/** Leaves the repository without `world/`, so the next host starts a new world; the old one goes to a backup branch. */
export async function deleteWorld(repo: WorldRepo, credentials: GitHubCredentials, backupLimit: number): Promise<void> {
  const signal = new AbortController().signal
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  const { treeSha, blobs } = await readCommitTree(client, head, signal)
  const removed = [...blobs.keys()]
    .filter((path) => path.startsWith(`${WORLD_FOLDER}/`))
    .map((path): TreeChange => ({ path, sha: null }))
  if (removed.length === 0) return
  await backUpWorldBranch(client, backupLimit, signal)
  const commit = await createOrphanCommit(client, await createTree(client, removed, treeSha, signal), DELETE_COMMIT_MESSAGE, signal)
  await moveBranch(client, WORLD_BRANCH, commit, signal)
}
