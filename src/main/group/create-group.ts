import type { CreateGroupRequest, Group, GroupSettings } from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { createLockBranch, resolveWorldRepo } from '../github/world-repos'
import type { GroupStorage } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { assertNoActiveHost } from '../session/host-lease'
import { assertIsWorldFolder } from '../world/world-files'
import { encodeGroupSettings, readGroupSettings, withWorldVersion, writeGroupSettings } from './group-settings'
import { importWorld } from './import-world'
import { WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const WORLD_EXISTS_MESSAGE = 'Esse repositório já tem um mundo'

async function assertNoWorld(storage: GroupStorage, signal: AbortSignal): Promise<void> {
  const head = await storage.readHead(WORLD_BRANCH, signal)
  if (!head) return
  const { blobs } = await storage.readSnapshot(head, signal)
  if ([...blobs.keys()].some((path) => path.startsWith(`${WORLD_FOLDER}/`))) throw new Error(WORLD_EXISTS_MESSAGE)
}

/** Without an import only the settings change, so recreating a group over an old repo keeps its world. */
export async function createGroup(request: CreateGroupRequest, login: string, credentials: StorageCredentials): Promise<Group> {
  // Group creation has no cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  // Checked before the repository exists, so a wrong folder leaves nothing half-created.
  if (request.importWorldFrom) await assertIsWorldFolder(request.importWorldFrom)
  const repo = await resolveWorldRepo(request.repo, login, credentials)
  const storage = openGroupStorage(repo, credentials)
  await assertNoActiveHost(storage)
  if (request.importWorldFrom) await assertNoWorld(storage, signal)
  const { minecraftVersion, radminNetwork, radminPassword } = request
  const previous = request.repo.mode === 'existing' ? await readGroupSettings(storage) : undefined
  const serverOptions = previous ? previous.serverOptions : { ...DEFAULT_SERVER_OPTIONS }
  const chosen: GroupSettings = { minecraftVersion, ...previous, radminNetwork, radminPassword, serverOptions }
  const settings = request.importWorldFrom ? await withWorldVersion(chosen, request.importWorldFrom) : chosen
  const settingsContent = encodeGroupSettings(settings)
  const settingsCommit = await writeGroupSettings(storage, settingsContent)
  if (request.importWorldFrom) await importWorld(storage, request.importWorldFrom, settingsContent, settingsCommit, signal)
  await createLockBranch(storage, settingsContent, signal)
  return { ...repo, radminNetwork, radminPassword }
}
