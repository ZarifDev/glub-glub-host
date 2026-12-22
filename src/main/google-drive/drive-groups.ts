import type { StoredRepo, WorldRepoChoice } from '../../shared/contract'
import { isSameRepo } from '../../shared/world-repo'
import { pickFreeName } from '../storage/pick-free-name'
import type { DriveCredentials } from './drive-credentials'
import { GoogleClient } from './google-client'
import { createGroupFolder, listOwnFolders, toGroupName } from './group-folder'

const NOT_FOUND_MESSAGE = 'Servidor não encontrado no Google Drive'

export async function listDriveGroups(credentials: DriveCredentials): Promise<StoredRepo[]> {
  const folders = await listOwnFolders(new GoogleClient(credentials))
  return folders.map(({ id, name }) => ({ owner: credentials.login, name: toGroupName(name), driveFolderId: id }))
}

/** Drive accepts two folders of the same name, but each PC keeps a group in a folder named after it. */
export async function resolveDriveGroup(choice: WorldRepoChoice, credentials: DriveCredentials): Promise<StoredRepo> {
  const groups = await listDriveGroups(credentials)
  if (choice.mode === 'existing') {
    const existing = groups.find((group) => isSameRepo(group, choice.repo))
    if (!existing) throw new Error(NOT_FOUND_MESSAGE)
    return existing
  }
  const taken = new Set(groups.map(({ name }) => name.toLowerCase()))
  const name = await pickFreeName(toGroupName(choice.name), async (candidate) => taken.has(candidate.toLowerCase()))
  return { owner: credentials.login, name, driveFolderId: await createGroupFolder(new GoogleClient(credentials), name) }
}
