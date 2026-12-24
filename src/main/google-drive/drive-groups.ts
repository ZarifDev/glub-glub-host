import type { StoredRepo } from '../../shared/contract'
import { pickFreeName } from '../storage/pick-free-name'
import type { DriveCredentials } from './drive-credentials'
import { GoogleClient } from './google-client'
import { createGroupFolder, listOwnFolders, listSharedFolders, toGroupName } from './group-folder'

/** Groups of other people this account can write in, whether or not it ever joined them. */
export async function listSharedDriveGroups(credentials: DriveCredentials): Promise<StoredRepo[]> {
  const folders = await listSharedFolders(new GoogleClient(credentials))
  return folders.flatMap(({ id, name, owners, capabilities }) =>
    owners?.[0] && capabilities?.canEdit ? [{ owner: owners[0].emailAddress, name: toGroupName(name), driveFolderId: id }] : []
  )
}

/** Drive accepts two folders of the same name, but each PC keeps a group in a folder named after it. */
export async function createDriveGroup(chosenName: string, credentials: DriveCredentials): Promise<StoredRepo> {
  const client = new GoogleClient(credentials)
  const taken = new Set((await listOwnFolders(client)).map((folder) => toGroupName(folder.name).toLowerCase()))
  const name = await pickFreeName(toGroupName(chosenName), async (candidate) => taken.has(candidate.toLowerCase()))
  return { owner: credentials.login, name, driveFolderId: await createGroupFolder(client, name) }
}
