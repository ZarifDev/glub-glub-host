import { HttpStatus } from '../github/http-status'
import { LOCK_BRANCH, PLAYERS_BRANCH, WORLD_BRANCH } from '../group/repo-layout'
import { createDriveItem, DOCUMENT_MEDIA_TYPE, driveFileUrl, FOLDER_MEDIA_TYPE, listDriveFiles, ownedBy, updateDriveItem } from './drive-files'
import { hasGoogleStatus, type GoogleClient } from './google-client'

const FOLDER_FIELDS = 'id,name,trashed,properties,owners(emailAddress,me),capabilities(canEdit)'
const FOLDER_KIND = 'glub-glub-host'
const NOT_A_GROUP_MESSAGE = 'Essa pasta não é um servidor'
// Windows refuses these in the folder each PC names after the group.
const UNSAFE_NAME_CHARACTERS = /[\\/:*?"<>|\x00-\x1f]/g
const EDGE_DOTS_AND_SPACES = /^[. ]+|[. ]+$/g
const FALLBACK_NAME = 'grupo'
const MAX_NAME_LENGTH = 100

/** Branches kept in a register document each, whose ids are written on the folder. */
export const REGISTER_BRANCHES = [WORLD_BRANCH, LOCK_BRANCH, PLAYERS_BRANCH] as const

export interface FolderResponse {
  id: string
  name: string
  trashed?: boolean
  properties?: Record<string, string>
  owners?: { emailAddress: string; me?: boolean }[]
  capabilities?: { canEdit?: boolean }
}

/** The name becomes a folder on each PC, so whoever renames it in Drive must not pick a path. */
export function toGroupName(name: string): string {
  const safe = name.replace(UNSAFE_NAME_CHARACTERS, '-').slice(0, MAX_NAME_LENGTH).replace(EDGE_DOTS_AND_SPACES, '')
  return safe || FALLBACK_NAME
}

/** Undefined when this account cannot see the folder: Drive answers 404 without access. */
export async function readFolder(client: GoogleClient, folderId: string, signal?: AbortSignal): Promise<FolderResponse | undefined> {
  try {
    const folder = await client.requestJson<FolderResponse>('GET', driveFileUrl(folderId, `?fields=${FOLDER_FIELDS}`), { signal })
    return folder.trashed ? undefined : folder
  } catch (error) {
    if (hasGoogleStatus(error, HttpStatus.notFound)) return undefined
    throw error
  }
}

export function registerIdOf(folder: FolderResponse, branch: string): string {
  const id = folder.properties?.[branch]
  if (!id) throw new Error(NOT_A_GROUP_MESSAGE)
  return id
}

const GROUP_FOLDERS = `mimeType = '${FOLDER_MEDIA_TYPE}' and trashed = false and properties has { key='kind' and value='${FOLDER_KIND}' }`

export const listOwnFolders = (client: GoogleClient) => listDriveFiles(client, `${GROUP_FOLDERS} and ${ownedBy('me')}`, 'id,name')

export const listSharedFolders = (client: GoogleClient) =>
  listDriveFiles(client, `${GROUP_FOLDERS} and not ${ownedBy('me')}`, 'id,name,owners(emailAddress),capabilities(canEdit)')

/** The registers' ids go on the folder last: without them it is not a group, so a cut creation leaves nothing half usable. */
export async function createGroupFolder(client: GoogleClient, name: string): Promise<string> {
  const folderId = await createDriveItem(client, { name, mimeType: FOLDER_MEDIA_TYPE })
  const registers: Record<string, string> = {}
  for (const branch of REGISTER_BRANCHES) registers[branch] = await createDriveItem(client, { name: `${branch} (não apague)`, mimeType: DOCUMENT_MEDIA_TYPE, parents: [folderId] })
  await updateDriveItem(client, folderId, { properties: { kind: FOLDER_KIND, ...registers } })
  return folderId
}
