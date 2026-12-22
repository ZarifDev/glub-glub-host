import type { GroupStorage } from '../group-storage/group-storage'
import { backupDate, backupName, backupsToPrune } from '../sync/backup-retention'
import { WORLD_BRANCH } from './repo-layout'

export const BACKUP_BRANCH_PREFIX = 'backup-'

export const backupBranchName = (now: Date): string => BACKUP_BRANCH_PREFIX + backupName(now)

/** Keeps the current world in a new backup branch and drops the oldest ones past `limit`. */
export async function backUpWorldBranch(storage: GroupStorage, limit: number, signal: AbortSignal): Promise<void> {
  const head = await storage.readHead(WORLD_BRANCH, signal)
  if (!head) return
  const current = backupBranchName(new Date())
  await storage.createBranch(current, head, signal)
  const branches = await storage.listBranches(BACKUP_BRANCH_PREFIX, signal)
  const backups = branches.filter((branch) => branch <= current && branch.startsWith(BACKUP_BRANCH_PREFIX) && backupDate(branch.slice(BACKUP_BRANCH_PREFIX.length)))
  if (!backups.includes(current)) return
  const stale = backupsToPrune(backups, limit).filter((branch) => branch < current)
  await Promise.all(stale.map((branch) => storage.deleteBranch(branch, signal)))
}
