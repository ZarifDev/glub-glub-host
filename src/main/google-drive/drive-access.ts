import type { ModDownload, WorldRepo } from '../../shared/contract'
import { HttpStatus } from '../github/http-status'
import type { GroupAccess, GroupSummary, MemberSummary } from '../group-storage/group-access'
import { moveExtras } from '../mods/pack-extras'
import { encodeGroupSettings, readGroupSettings, writeGroupSettings } from '../group/group-settings'
import type { DriveCredentials } from './drive-credentials'
import { copyDriveFile, driveDownloadUrl, driveFileUrl, inFolder, listDriveFiles, ownedBy, updateDriveItem } from './drive-files'
import { GoogleClient, hasGoogleStatus } from './google-client'
import { DriveStorage } from './drive-storage'
import { listOwnFolders, readFolder, toGroupName } from './group-folder'

const EMAIL = /^[^\s@]+@[^\s@]+$/
const EMAIL_REQUIRED_MESSAGE = 'Digite o e-mail da conta Google'
const NO_ACCOUNT_MESSAGE = 'Esse e-mail não tem conta Google'
const NAME_TAKEN_MESSAGE = 'Já existe um servidor com esse nome'
const NOT_A_MEMBER_MESSAGE = 'Membro não encontrado'
const MEMBER_ROLES = new Set(['owner', 'organizer', 'fileOrganizer', 'writer'])

interface Permission {
  id: string
  type: string
  role: string
  emailAddress?: string
  deleted?: boolean
}

/** Whoever can write in the group's folder is a member. */
export class DriveAccess implements GroupAccess {
  private readonly client: GoogleClient

  constructor(
    private readonly repo: WorldRepo,
    private readonly folderId: string,
    private readonly credentials: DriveCredentials
  ) {
    this.client = new GoogleClient(credentials)
  }

  async describe(): Promise<GroupSummary | undefined> {
    const folder = await readFolder(this.client, this.folderId)
    const owner = folder?.owners?.[0]
    if (!folder || !owner) return undefined
    return { owner: owner.emailAddress, name: toGroupName(folder.name), isAdmin: owner.me === true, canPush: folder.capabilities?.canEdit === true }
  }

  /** Being added to the folder is enough: Drive has no invitation to accept. */
  async claim(): Promise<GroupSummary | undefined> {
    const summary = await this.describe()
    return summary?.canPush ? summary : undefined
  }

  async rename(name: string): Promise<WorldRepo> {
    const safeName = toGroupName(name)
    // Drive accepts two folders of one name, but on each PC they would share a folder.
    const others = (await listOwnFolders(this.client)).filter(({ id }) => id !== this.folderId)
    if (others.some((folder) => toGroupName(folder.name).toLowerCase() === safeName.toLowerCase())) throw new Error(NAME_TAKEN_MESSAGE)
    await updateDriveItem(this.client, this.folderId, { name: safeName })
    return { owner: this.repo.owner, name: safeName }
  }

  async listMembers(): Promise<MemberSummary[]> {
    return (await this.listPermissions()).flatMap(({ type, role, emailAddress, deleted }) =>
      type === 'user' && emailAddress && !deleted && MEMBER_ROLES.has(role) ? [{ login: emailAddress, isOwner: role === 'owner' }] : []
    )
  }

  async addMember(login: string, isInvitation = false): Promise<void> {
    if (!EMAIL.test(login)) throw new Error(EMAIL_REQUIRED_MESSAGE)
    try {
      await this.client.requestJson('POST', driveFileUrl(this.folderId, `/permissions?sendNotificationEmail=${isInvitation}`), { json: { type: 'user', role: 'writer', emailAddress: login } })
    } catch (error) {
      if (hasGoogleStatus(error, HttpStatus.badRequest)) throw new Error(NO_ACCOUNT_MESSAGE, { cause: error })
      throw error
    }
  }

  /** Nobody has to accept here. */
  async listInvited(): Promise<string[]> {
    return []
  }

  async removeMember(login: string): Promise<void> {
    const member = (await this.listPermissions()).find(({ emailAddress }) => emailAddress?.toLowerCase() === login.toLowerCase())
    if (!member) throw new Error(NOT_A_MEMBER_MESSAGE)
    const storage = new DriveStorage(this.folderId, this.credentials)
    await storage.adoptFilesOf(login, new AbortController().signal)
    await this.adoptModsOf(login, storage)
    await this.client.requestJson('DELETE', driveFileUrl(this.folderId, `/permissions/${encodeURIComponent(member.id)}`))
  }

  /** To Drive's trash, from where the owner can still take it back. */
  async deleteGroup(): Promise<boolean> {
    try {
      await updateDriveItem(this.client, this.folderId, { trashed: true })
    } catch (error) {
      if (!hasGoogleStatus(error, HttpStatus.notFound)) throw error
    }
    return true
  }

  /** Mods are outside the versions, named by address in the settings, so theirs are copied and the list follows. */
  private async adoptModsOf(login: string, storage: DriveStorage): Promise<void> {
    const settings = await readGroupSettings(storage)
    const mods = settings?.mods
    if (!mods) return
    const theirs = await listDriveFiles(this.client, `${inFolder(this.folderId)} and ${ownedBy(login)}`, 'id,name')
    const byUrl = new Map(theirs.map((file) => [driveDownloadUrl(file.id), file]))
    let isChanged = false
    const adopt = async <Download extends ModDownload>(asset: Download): Promise<Download> => {
      const file = byUrl.get(asset.url)
      if (!file) return asset
      isChanged = true
      return { ...asset, url: driveDownloadUrl(await copyDriveFile(this.client, file.id, { name: file.name, parents: [this.folderId] })) }
    }
    const files = []
    for (const file of mods.files) files.push(await adopt(file))
    const extras = await moveExtras(mods, adopt)
    if (isChanged) await writeGroupSettings(storage, encodeGroupSettings({ ...settings, mods: { ...mods, files, ...extras } }))
  }

  private async listPermissions(): Promise<Permission[]> {
    const permissions: Permission[] = []
    let pageToken: string | undefined
    do {
      const params = new URLSearchParams({ pageSize: '100', fields: 'nextPageToken,permissions(id,type,role,emailAddress,deleted)', ...(pageToken && { pageToken }) })
      const page = await this.client.requestJson<{ permissions?: Permission[]; nextPageToken?: string }>('GET', driveFileUrl(this.folderId, `/permissions?${params}`))
      permissions.push(...(page.permissions ?? []))
      pageToken = page.nextPageToken
    } while (pageToken)
    return permissions
  }
}
