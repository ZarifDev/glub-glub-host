import type { GitHubClient } from '../github/client'
import { createBranch, deleteBranch, listBranches, readBranchHead } from '../github/git-data'
import { backupsToPrune } from '../sync/backup-retention'
import { WORLD_BRANCH } from './repo-layout'

const BACKUP_BRANCH_PREFIX = 'backup-'
const TIME_PAD_LENGTH = 2

const pad = (value: number): string => String(value).padStart(TIME_PAD_LENGTH, '0')

export const backupBranchName = (moment: Date): string =>
  `${BACKUP_BRANCH_PREFIX}${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}-${pad(moment.getHours())}${pad(moment.getMinutes())}`

/** Keeps the current world in a new backup branch and drops the oldest ones past `limit`. */
export async function backUpWorldBranch(client: GitHubClient, limit: number, signal: AbortSignal): Promise<void> {
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  await createBranch(client, backupBranchName(new Date()), head, signal)
  const stale = backupsToPrune(await listBranches(client, BACKUP_BRANCH_PREFIX, signal), limit)
  await Promise.all(stale.map((branch) => deleteBranch(client, branch, signal)))
}
