import type { StoredRepo } from '../../shared/contract'
import type { FileChange } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { assertNoActiveHost } from '../session/host-lease'
import { assertIsWorldFolder } from '../world/world-files'
import { backUpWorldBranch } from './backup-branches'
import { encodeGroupSettings, requireGroupSettings, withWorldVersion } from './group-settings'
import { importWorld } from './import-world'
import { WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const DELETE_COMMIT_MESSAGE = 'Mundo apagado'

/** The previous world stays reachable in a backup branch, since the world branch is rewritten from scratch. */
export async function replaceWorld(repo: StoredRepo, folder: string, credentials: StorageCredentials, backupLimit: number): Promise<void> {
  await assertIsWorldFolder(folder)
  // No cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  const storage = openGroupStorage(repo, credentials)
  await assertNoActiveHost(storage)
  const settings = await withWorldVersion(await requireGroupSettings(storage), folder)
  await backUpWorldBranch(storage, backupLimit, signal)
  const baseCommit = await storage.readHead(WORLD_BRANCH, signal)
  await importWorld(storage, folder, encodeGroupSettings(settings), baseCommit, signal)
}

/** Leaves the repository without `world/`, so the next host starts a new world; the old one goes to a backup branch. */
export async function deleteWorld(repo: StoredRepo, credentials: StorageCredentials, backupLimit: number): Promise<void> {
  const signal = new AbortController().signal
  const storage = openGroupStorage(repo, credentials)
  await assertNoActiveHost(storage)
  const head = await storage.readHead(WORLD_BRANCH, signal)
  if (!head) return
  const { blobs } = await storage.readSnapshot(head, signal)
  const removed = [...blobs.keys()]
    .filter((path) => path.startsWith(`${WORLD_FOLDER}/`))
    .map((path): FileChange => ({ path, blob: null }))
  if (removed.length === 0) return
  await backUpWorldBranch(storage, backupLimit, signal)
  await storage.commit({ branch: WORLD_BRANCH, baseCommit: head, changes: removed, message: DELETE_COMMIT_MESSAGE, signal })
}
