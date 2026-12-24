import { BACKUP_BRANCH_PREFIX } from '../group/backup-branches'
import { SETTINGS_FILE, WORLD_BRANCH } from '../group/repo-layout'
import type { FileChange, GroupStorage } from './group-storage'

const EMPTIED_MESSAGE = 'Servidor mudou de lugar'

/**
 * Takes the world, its backups and the mods out of a place the group left. The lock stays, being what tells everyone
 * where the group went, and so do the players' names, which is how each finds their character there.
 */
export async function dropGroupContents(storage: GroupStorage, signal: AbortSignal): Promise<void> {
  const head = await storage.readHead(WORLD_BRANCH, signal)
  const files = head ? [...(await storage.readSnapshot(head, signal)).blobs.keys()].filter((path) => path !== SETTINGS_FILE) : []
  if (files.length > 0) {
    const changes = files.map((path): FileChange => ({ path, blob: null }))
    await storage.commit({ branch: WORLD_BRANCH, baseCommit: head, changes, message: EMPTIED_MESSAGE, signal })
  }
  for (const branch of await storage.listBranches(BACKUP_BRANCH_PREFIX, signal)) await storage.deleteBranch(branch, signal)
  await storage.dropLeftFiles(signal)
}
