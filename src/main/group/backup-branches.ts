import type { GitHubClient } from '../github/client'
import { createBranch, deleteBranch, listBranches, readBranchHead } from '../github/git-data'
import { backupName, backupsToPrune } from '../sync/backup-retention'
import { WORLD_BRANCH } from './repo-layout'

export const BACKUP_BRANCH_PREFIX = 'backup-'

export const backupBranchName = (now: Date): string => BACKUP_BRANCH_PREFIX + backupName(now)

/** Keeps the current world in a new backup branch and drops the oldest ones past `limit`. */
export async function backUpWorldBranch(client: GitHubClient, limit: number, signal: AbortSignal): Promise<void> {
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  await createBranch(client, backupBranchName(new Date()), head, signal)
  const stale = backupsToPrune(await listBranches(client, BACKUP_BRANCH_PREFIX, signal), limit)
  await Promise.all(stale.map((branch) => deleteBranch(client, branch, signal)))
}
