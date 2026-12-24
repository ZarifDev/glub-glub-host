import type { CreateGroupRequest, Group, GroupSettings, StoredRepo } from '../../shared/contract'
import { createGroupRepo, openGroupAccess, openGroupStorage, prepareLock, type StorageCredentials } from '../group-storage/open-group-storage'
import { assertIsWorldFolder } from '../world/world-files'
import { encodeGroupSettings, withWorldVersion, writeGroupSettings } from './group-settings'
import { importWorld } from './import-world'

/** Nobody would find it again, and another try would make one more beside it. */
async function discardUnfinished(repo: StoredRepo, credentials: StorageCredentials): Promise<void> {
  const isGone = await openGroupAccess(repo, credentials).deleteGroup().catch((error: unknown) => void console.warn('Servidor incompleto não excluído', error))
  if (isGone === false) console.warn('Servidor incompleto mantido, a conta não permite excluir', repo.name)
}

export async function createGroup(request: CreateGroupRequest, login: string, credentials: StorageCredentials): Promise<Group> {
  // Checked before the repository exists, so a wrong folder leaves nothing half-created.
  if (request.importWorldFrom) await assertIsWorldFolder(request.importWorldFrom)
  const repo = await createGroupRepo(request.name, login, credentials)
  try {
    return await fillGroup(repo, request, credentials)
  } catch (error) {
    await discardUnfinished(repo, credentials)
    throw error
  }
}

async function fillGroup(repo: StoredRepo, request: CreateGroupRequest, credentials: StorageCredentials): Promise<Group> {
  // Group creation has no cancel button; the signal only stops the transfer workers on their first failure.
  const signal = new AbortController().signal
  const storage = openGroupStorage(repo, credentials)
  const { minecraftVersion, isOnlineMode, serverOptions, radminNetwork, radminPassword } = request
  const chosen: GroupSettings = { minecraftVersion, isOnlineMode, serverOptions, radminNetwork, radminPassword }
  const settings = request.importWorldFrom && !request.isVersionOfPack ? await withWorldVersion(chosen, request.importWorldFrom) : chosen
  const settingsContent = encodeGroupSettings(settings)
  const settingsCommit = await writeGroupSettings(storage, settingsContent)
  if (request.importWorldFrom) await importWorld(storage, request.importWorldFrom, settingsContent, settingsCommit, signal)
  await prepareLock(storage, credentials, settingsContent, signal)
  return { ...repo, radminNetwork, radminPassword }
}
