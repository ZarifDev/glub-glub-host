import { chosenCommandAccess, isCommandAccess, type CommandAccess } from '../../shared/command-access'
import type {
  BackupEntry,
  CreateGroupRequest,
  Group,
  GroupDeletion,
  GroupMember,
  GroupSettings,
  JoinState,
  LocalProfile,
  ServerOptions,
  StorageKind,
  StoredRepo,
  TransferProgress,
  WorldRepo
} from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { resolveNewWorld, type NewWorld } from '../../shared/new-world'
import { accountOf, accountOfKind, STORAGE_KINDS, storageKindOf } from '../../shared/storage-account'
import { assertNoActiveHost, readLock, redirectMoved } from '../session/host-lease'
import { findActiveGroup, isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { ModPublishing } from './mod-publishing'
import { GroupOverview } from './group-overview'
import { GROUP_CHANGED_MESSAGE, NO_GROUP_MESSAGE, SavedGroups, UNKNOWN_GROUP_MESSAGE, type SignedIn } from './saved-groups'
import type { ProfileStore } from '../account/profile-store'
import type { ExtrasCache } from '../mods/extras-cache'
import type { GroupBeacon } from '../lan/group-beacon'
import { dropGroupContents } from '../group-storage/drop-group-contents'
import { createGroupRepo, isDriveCredentials, listGroupInvites, openGroupAccess, openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { SESSION_ACTIVE_MESSAGE, type RemoteActivityObservation } from '../session/session-controller'
import type { RadminNetworks } from '../setup/radmin-network'
import { pictureOf } from '../../shared/picture'
import { SerialQueue } from '../storage/serial-queue'
import { publishPlayerProfile, readPlayerProfile, type PlayerProfile } from './player-profiles'
import { declineInvitation } from './collaborators'
import { createGroup } from './create-group'
import { readGroupSettings, requireGroupSettings, updateGroupSettings, type SettingsChange } from './group-settings'
import { joinOwnNetwork } from './own-network'
import { readCommandAccess, writeCommandAccess } from './stored-command-access'
import { decodeInvite, encodeInvite } from './invite-code'
import { JoinFlow } from './join-flow'
import { earlierPlacesOf, moveGroup } from './move-group'
import { renameRepo } from './rename-repo'
import { deleteWorld, replaceWorld } from './replace-world'
import { deleteLocalBackup, listCloudBackups, listLocalBackups } from './world-backups'

const OWNER_ONLY_MESSAGE = 'Só o dono do servidor pode mudar a rede'
const MANUAL_JOIN_MESSAGE = 'Entre na rede pelo Radmin'
const GROUP_IN_USE_MESSAGE = 'Servidor em uso'
const REPO_REFERENCE = /^([a-z\d-]+)\/([a-z\d_-][a-z\d_.-]*)$/i
const MANUAL_PASSWORD_MESSAGE = 'Não mudei a senha no Radmin'
const MANAGE_OWNER_ONLY_MESSAGE = 'Só o dono do servidor pode fazer isso'
const INVALID_COMMAND_ACCESS_MESSAGE = 'Escolha inválida'
const NAME_REQUIRED_MESSAGE = 'Digite um nome'
const STILL_IN_NETWORK_MESSAGE = 'Saia da rede no Radmin'
const OWNER_STAYS_MESSAGE = 'O dono não sai do servidor'
const UNSENT_WORLD_MESSAGE = 'Envie o mundo pendente antes'
const MODS_PIN_VERSION_MESSAGE = 'Remova os mods antes'
const MODS_BUSY_MESSAGE = 'Já há um envio de mods'
const MOVE_START: TransferProgress = { doneBytes: 0, totalBytes: 0 }
const MOVING_MESSAGE = 'O servidor está mudando de lugar'
const DELETING_MESSAGE = 'O servidor está sendo excluído'
const OLD_PLACE_LEFT_MESSAGE = 'Mudou, mas o antigo não foi apagado'
const NETWORK_LEFT_MESSAGE = 'Excluído, menos a rede no Radmin'
const FILES_LEFT_MESSAGE = 'Excluído, menos arquivos abertos neste PC'
const BOTH_LEFT_MESSAGE = 'Excluído, menos a rede no Radmin e arquivos abertos'
const ALREADY_LISTED_MESSAGE = 'Esse servidor já está na lista'

const withDeclinedFolder = (profile: LocalProfile, folderId: string): LocalProfile => ({
  ...profile,
  declinedDriveFolderIds: [...new Set([...(profile.declinedDriveFolderIds ?? []), folderId])]
})

const withoutGroup = (profile: LocalProfile, group: WorldRepo): LocalProfile => {
  const groups = profile.groups.filter((known) => !isSameRepo(known, group))
  const next = findActiveGroup({ groups, activeGroup: profile.activeGroup }) ?? groups[0]
  return { ...profile, groups, activeGroup: next && { owner: next.owner, name: next.name } }
}

export interface GroupServiceDeps {
  profiles: ProfileStore
  radmin: RadminNetworks
  beacon: Pick<
    GroupBeacon,
    'announce' | 'answerJoinRequest' | 'sendJoinRequest' | 'stopJoinRequest' | 'isOwnerOnline' | 'isListening' | 'onlinePlayerNames'
  >
  loadCredentials(kind: StorageKind): Promise<StorageCredentials | undefined>
  logout(kind: StorageKind): Promise<void>
  publishJoinState(state: JoinState): void
  /** Where the mods' digests are kept between publishes. */
  modDigestCachePath: string
  jarHashesPath: string
  extrasCache: ExtrasCache
  pendingModsPathOf(repo: WorldRepo): string
  installedModsDirOf(repo: WorldRepo): string
  readLastServerMods(repo: WorldRepo): Promise<string[] | undefined>
  /** Undefined once the upload is over. */
  publishModUpload(id: string | undefined): void
  publishModsProgress(progress: TransferProgress | undefined): void
  /** Undefined once the move is over. */
  publishMoveProgress(progress: TransferProgress | undefined): void
  publishGroupInfoChanged(repo: WorldRepo): void
  isSessionActive(): boolean
  isGroupInUse(): boolean
  observeRemoteActivity(repo: WorldRepo): (view?: RemoteActivityObservation) => void
  resetSyncState(repo: WorldRepo): Promise<void>
  hasUnsentWorld(repo: WorldRepo): Promise<boolean>
  /** The folder in use first, then any other that still holds backups. */
  backupsDirsOf(repo: WorldRepo): Promise<string[]>
  /** Waits for the session to let go of the world and the lock; `resumeSession` opens it again. */
  pauseSession(): Promise<void>
  /** False when something of the group could not be taken from this PC. */
  trashLocalGroup(group: Group): Promise<boolean>
  resumeSession(): Promise<void>
  /** Closes the session on the group first, since it reads and writes that folder. */
  moveLocalGroup(from: WorldRepo, to: WorldRepo): Promise<void>
}

export class GroupService {
  private joinFlow?: JoinFlow
  private move?: { abort: AbortController; done: Promise<void> }
  private refresh?: Promise<void>

  private deletion?: Group
  /** From the group being saved until it has all it was asked with; its session waits for that. */
  isCreating = false

  /** Its session must not open again while it goes away. */
  get isDeleting(): boolean {
    return this.deletion !== undefined
  }

  get isMoving(): boolean {
    return this.move !== undefined
  }
  private readonly publishedProfiles = new Map<string, string>()
  // In order, so an older picture never lands after a newer one.
  private readonly profileQueue = new SerialQueue()
  private readonly saved: SavedGroups
  // The screen does not wait for a save, so the last one asked for must also be the last one written.
  private readonly settingsWrites = new SerialQueue()
  readonly mods: ModPublishing
  readonly overview: GroupOverview

  constructor(private readonly deps: GroupServiceDeps) {
    this.saved = new SavedGroups(deps)
    this.mods = new ModPublishing(deps, this.saved, {
      assertNoActiveSession: () => this.assertNoActiveSession(),
      change: (change, repo) => this.changeGroupSettings(change, repo)
    })
    this.overview = new GroupOverview(deps, this.saved)
  }

  /** A request to join lives only in memory, so closing the app would drop it. */
  get isJoining(): boolean {
    return this.joinFlow?.isWaiting ?? false
  }

  /** Keeps the LAN announcement and any pending join in step with the saved profile. */
  applyProfile(profile: LocalProfile, credentials: StorageCredentials | undefined): void {
    const group = findActiveGroup(profile)
    const { playerName } = profile
    const account = accountOf(profile, group)
    // The request may be for a group of another account than the one in use.
    if (!profile.account && !profile.driveAccount) this.cancelJoin()
    if (!group || !account || !credentials) return this.deps.beacon.announce(undefined)
    const repo = { owner: group.owner, name: group.name, driveFolderId: group.driveFolderId }
    if (group.awaitsAccess) {
      this.deps.beacon.announce(undefined)
      if (!this.isJoining) this.startJoin(repo, group).catch((error: unknown) => console.warn('Entrada no novo lugar do servidor não pedida', error))
      return
    }
    const isOwner = isOwnedBy(group, account.login)
    this.deps.beacon.announce({ repo, radminNetwork: group.radminNetwork, playerName: playerName || account.login, isOwner, login: account.login })
    if (playerName) this.shareProfile(repo, credentials, account.login, { nick: playerName, ...pictureOf(profile), skin: profile.skin, previousNicks: group.previousNicks })
  }

  /** Lets the other members see this player's nick and picture, even while offline. */
  private shareProfile(repo: StoredRepo, credentials: StorageCredentials, login: string, shared: PlayerProfile): void {
    const key = `${repo.owner}/${repo.name}`
    const version = JSON.stringify([login, shared])
    if (this.publishedProfiles.get(key) === version) return
    this.publishedProfiles.set(key, version)
    this.profileQueue.run(() => publishPlayerProfile(openGroupStorage(repo, credentials), login, shared)).catch((error: unknown) => {
      this.publishedProfiles.delete(key)
      console.warn('Perfil não publicado no servidor', error)
    })
  }

  /** Answers with the logins that could not be invited, since the group exists all the same. */
  async createGroup(request: CreateGroupRequest): Promise<string[]> {
    const { credentials, profile } = await this.saved.requireSignedIn(request.storage)
    const group = await createGroup(request, profile.account.login, credentials)
    this.isCreating = true
    try {
      return await this.furnish(group, credentials, request)
    } finally {
      this.isCreating = false
      await this.deps.resumeSession()
    }
  }

  private async furnish(group: Group, credentials: StorageCredentials, request: CreateGroupRequest): Promise<string[]> {
    await this.saved.save(group)
    // Waited for, since the invite carries the network's name; opening the server tries again if this fails.
    await this.joinNetwork(group).catch((error: unknown) => console.warn('Rede do servidor não criada', error))
    await this.mods.queueFirstMods(group, request.mods)
    const access = openGroupAccess(group, credentials)
    const uninvited: string[] = []
    // After the network, whose name whoever accepts reads from the group.
    for (const login of request.invitedLogins) {
      await access.addMember(login, true).catch((error: unknown) => {
        console.warn('Convite não enviado', error)
        uninvited.push(login)
      })
    }
    return uninvited
  }

  async inviteMember(repo: WorldRepo, login: string): Promise<void> {
    const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    await openGroupAccess(group, credentials).addMember(login, true)
  }

  async listInvitedLogins(repo: WorldRepo): Promise<string[]> {
    const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    return openGroupAccess(group, credentials).listInvited()
  }

  async listReceivedInvites(): Promise<StoredRepo[]> {
    const profile = await this.deps.profiles.load()
    const found = await Promise.all(STORAGE_KINDS.map(async (kind) => {
      try {
        const credentials = await this.deps.loadCredentials(kind)
        return credentials ? await listGroupInvites(credentials) : []
      } catch (error) {
        // One service being out does not hide what the other has.
        console.warn('Convites não lidos', error)
        return []
      }
    }))
    // A group that moved leaves its old folder shared.
    const known = profile.groups.flatMap((group) => [group, ...(group.movedFrom ?? [])])
    return found.flat().filter((invite) =>
      !known.some((group) => isSameRepo(group, invite) || (invite.driveFolderId !== undefined && group.driveFolderId === invite.driveFolderId)) &&
      !(invite.driveFolderId && profile.declinedDriveFolderIds?.includes(invite.driveFolderId))
    )
  }

  async declineInvite(repo: StoredRepo): Promise<void> {
    const { driveFolderId } = repo
    if (driveFolderId) return void (await this.deps.profiles.update((profile) => withDeclinedFolder(profile, driveFolderId)))
    const credentials = await this.deps.loadCredentials('github')
    if (credentials && !isDriveCredentials(credentials)) await declineInvitation(repo, credentials)
  }

  /** The group as it is once in its network, whose name may have to change for the owner. Undefined when Radmin could not be driven. */
  async joinNetwork(repo: WorldRepo, signal?: AbortSignal): Promise<Group | undefined> {
    const { credentials, group, profile } = await this.saved.requireGroup(repo)
    if (!isOwnedBy(group, profile.account.login)) return (await this.deps.radmin.join(group, false, signal)) ? group : undefined
    const radminNetwork = await joinOwnNetwork(this.deps.radmin, group, signal)
    if (radminNetwork === undefined) return undefined
    if (radminNetwork === group.radminNetwork) return group
    await updateGroupSettings(group, { radminNetwork }, credentials)
    await this.saved.update(group, { radminNetwork })
    return { ...group, radminNetwork }
  }

  /** Answers with what could not be done after the group had already moved. */
  async moveGroup(repo: WorldRepo, kind: StorageKind, isOldErased = false): Promise<string | undefined> {
    this.assertNoActiveSession()
    const { credentials, group, profile } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    if (storageKindOf(group) === kind) return undefined
    const destination = await this.saved.requireSignedIn(kind)
    await this.assertNoUnsentWorld(group)
    this.assertGroupUnused()
    const abort = new AbortController()
    let leftover: string | undefined
    const run = async (): Promise<void> => {
      try {
        this.deps.publishMoveProgress(MOVE_START)
        await this.deps.pauseSession()
        const target = await this.openMoveTarget(group, kind, destination)
        const onProgress = (progress: TransferProgress) => this.deps.publishMoveProgress(progress)
        const { login } = profile.account
        const moved = await moveGroup({ group, credentials, login, playerName: profile.playerName || login, to: { repo: target, credentials: destination.credentials }, onProgress, signal: abort.signal })
        await this.redirectEarlierPlaces(group, moved)
        await this.followMove(group, moved)
        if (isOldErased) leftover = await this.eraseOldPlace(group, credentials)
      } catch (error) {
        if (!abort.signal.aborted) throw error
      } finally {
        this.move = undefined
        this.deps.publishMoveProgress(undefined)
        await this.deps.resumeSession()
      }
    }
    this.move = { abort, done: run() }
    await this.move.done
    return leftover
  }

  /** The group is whole in the new place by now, so trouble here only leaves the copy. */
  private async eraseOldPlace(group: Group, credentials: StorageCredentials): Promise<string | undefined> {
    try {
      await dropGroupContents(openGroupStorage(group, credentials), new AbortController().signal)
      return undefined
    } catch (error) {
      console.warn('Lugar antigo do servidor não apagado', error)
      return OLD_PLACE_LEFT_MESSAGE
    }
  }

  /** Answers once the group's lock is free again. */
  async cancelGroupMove(): Promise<void> {
    this.move?.abort.abort()
    // What went wrong is told to whoever started the move.
    await Promise.allSettled([this.move?.done])
  }

  /** The copy left by a try that was cut, or a new place under the same name. */
  private async openMoveTarget(group: Group, kind: StorageKind, { credentials, profile }: SignedIn): Promise<StoredRepo> {
    const { moveTarget } = group
    if (moveTarget && storageKindOf(moveTarget) === kind && (await openGroupAccess(moveTarget, credentials).describe())?.isAdmin) return moveTarget
    const target = await createGroupRepo(group.name, profile.account.login, credentials)
    await this.saved.update(group, { moveTarget: target })
    return target
  }

  private async redirectEarlierPlaces(group: Group, moved: Group): Promise<void> {
    for (const place of group.movedFrom ?? []) {
      try {
        const credentials = await this.deps.loadCredentials(storageKindOf(place))
        if (credentials) await redirectMoved(openGroupStorage(place, credentials), encodeInvite(moved))
      } catch (error) {
        // Whoever is still there goes through the stops in between instead.
        console.warn('Lugar antigo do servidor não atualizado', error)
      }
    }
  }

  /** Read from where the group is, or from where it was while this PC has no way into the new place. */
  private async findMove(group: Group): Promise<Group | undefined> {
    const isInside = !group.awaitsAccess && (await this.deps.loadCredentials(storageKindOf(group)))
    for (const place of isInside ? [group] : (group.movedFrom ?? [])) {
      const credentials = await this.deps.loadCredentials(storageKindOf(place))
      const movedTo = credentials && (await readLock(openGroupStorage(place, credentials)))?.lock?.movedTo
      const moved = movedTo && decodeInvite(movedTo)
      if (moved && !isSameRepo(moved, group)) return moved
    }
    return undefined
  }

  /** The local folder and world go along; what is missing is only the way in, asked for once the account exists. */
  private async followMove(group: Group, moved: Group): Promise<void> {
    const profile = await this.deps.profiles.load()
    const login = accountOfKind(profile, storageKindOf(moved))?.login
    const shared = await this.readOwnSharedProfile(group, profile)
    await this.relocate(group, {
      owner: moved.owner,
      name: moved.name,
      driveFolderId: moved.driveFolderId,
      radminNetwork: moved.radminNetwork,
      radminPassword: moved.radminPassword,
      operators: undefined,
      moveTarget: undefined,
      movedFrom: earlierPlacesOf(group),
      awaitsAccess: !login || !isOwnedBy(moved, login) || undefined,
      previousNicks: shared ? [shared.nick, ...(shared.previousNicks ?? [])] : group.previousNicks
    })
  }

  private async readOwnSharedProfile(group: Group, profile: LocalProfile): Promise<PlayerProfile | undefined> {
    const credentials = await this.deps.loadCredentials(storageKindOf(group))
    const login = accountOf(profile, group)?.login
    if (group.awaitsAccess || !credentials || !login) return undefined
    return readPlayerProfile(openGroupStorage(group, credentials), login)
  }

  async readInviteCode(repo?: WorldRepo): Promise<string> {
    return encodeInvite((await this.saved.requireGroup(repo)).group)
  }

  requestJoin(repo: StoredRepo): Promise<void> {
    return this.startJoin(repo)
  }

  requestJoinWithCode(inviteCode: string): Promise<void> {
    const reference = REPO_REFERENCE.exec(inviteCode)
    if (reference) return this.restoreGroup({ owner: reference[1], name: reference[2] })
    const group = decodeInvite(inviteCode)
    return this.startJoin({ owner: group.owner, name: group.name, driveFolderId: group.driveFolderId }, group)
  }

  private async restoreGroup(repo: WorldRepo): Promise<void> {
    this.assertGroupUnused()
    const { credentials, profile } = await this.saved.requireSignedIn('github')
    const summary = await openGroupAccess(repo, credentials).describe()
    if (!summary?.canPush || !isSameRepo(summary, repo)) throw new Error(UNKNOWN_GROUP_MESSAGE)
    const { radminNetwork, radminPassword, operators, mods } = await requireGroupSettings(openGroupStorage(repo, credentials))
    if (typeof radminNetwork !== 'string' || typeof radminPassword !== 'string') throw new Error(UNKNOWN_GROUP_MESSAGE)
    const restored = { owner: summary.owner, name: summary.name, radminNetwork, radminPassword, operators, hasMods: Boolean(mods) }
    await this.deps.profiles.update((current) => {
      this.assertGroupUnused()
      if (current.account?.login !== profile.account.login || current.activeGroup !== profile.activeGroup) throw new Error(GROUP_CHANGED_MESSAGE)
      const groups = current.groups.some((known) => isSameRepo(known, repo)) ? current.groups : [...current.groups, restored]
      return { ...current, groups, activeGroup: { owner: summary.owner, name: summary.name } }
    })
    this.deps.publishJoinState({ phase: 'accepted', repo })
  }

  cancelJoin(): void {
    if (!this.joinFlow) return
    this.joinFlow.cancel()
    this.joinFlow = undefined
  }

  markDeclined(repo: WorldRepo): void {
    this.joinFlow?.markDeclined(repo)
  }

  async answerJoinRequest(login: string, isAccepted: boolean): Promise<void> {
    if (isAccepted) {
      const { credentials, group } = await this.saved.requireSignedIn()
      if (!group) throw new Error(NO_GROUP_MESSAGE)
      await openGroupAccess(group, credentials).addMember(login)
    }
    this.deps.beacon.answerJoinRequest(login, isAccepted)
  }

  async joinRadmin(): Promise<void> {
    const { group } = await this.saved.requireActiveGroup()
    if (!(await this.joinNetwork(group))) throw new Error(MANUAL_JOIN_MESSAGE)
  }

  async updateRadmin(repo: WorldRepo, radminNetwork: string, radminPassword: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.saved.requireOwnedGroup(OWNER_ONLY_MESSAGE, repo)
    this.assertGroupUnused()
    if (await readLock(openGroupStorage(group, credentials))) throw new Error(GROUP_IN_USE_MESSAGE)
    const next = { radminNetwork, radminPassword }
    const isRenamed = radminNetwork !== group.radminNetwork
    // Radmin goes first, so a failure there leaves the group pointing at a network that still works.
    if (isRenamed) {
      const joined = await joinOwnNetwork(this.deps.radmin, next)
      if (!joined) throw new Error(MANUAL_JOIN_MESSAGE)
      next.radminNetwork = joined
    } else if (radminPassword !== group.radminPassword && !(await this.deps.radmin.changePassword(next))) {
      throw new Error(MANUAL_PASSWORD_MESSAGE)
    }
    await updateGroupSettings(group, next, credentials)
    await this.saved.update(group, next)
  }

  /** Members learn about a network, name or place the owner changed the next time the app opens. */
  refreshGroupSettings(): Promise<void> {
    this.refresh ??= this.readGroupChanges().finally(() => (this.refresh = undefined))
    return this.refresh
  }

  private async readGroupChanges(): Promise<void> {
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!group || this.isMoving || this.isDeleting) return
    const moved = await this.findMove(group)
    if (moved) {
      if (!this.deps.isSessionActive()) await this.followMove(group, moved)
      return
    }
    const credentials = await this.deps.loadCredentials(storageKindOf(group))
    if (!credentials || group.awaitsAccess) return
    // GitHub redirects requests for a renamed repository, so the old name still reaches it.
    const settings = await readGroupSettings(openGroupStorage(group, credentials))
    if (settings) {
      const { radminNetwork, radminPassword, operators = [] } = settings
      const isSame = radminNetwork === group.radminNetwork && radminPassword === group.radminPassword && String(operators) === String(group.operators ?? [])
      // By name: what else is being prepared may have saved the group again since it was read.
      if (!isSame) await this.saved.update(group, { radminNetwork, radminPassword, operators })
    }
    const summary = await openGroupAccess(group, credentials).describe()
    if (summary && !this.deps.isSessionActive()) await this.applyRename(group, summary)
  }

  async switchGroup(repo: WorldRepo): Promise<void> {
    this.assertNoActiveSession()
    this.assertNoLongChange()
    await this.deps.profiles.update((profile) => {
      this.assertNoActiveSession()
      this.assertNoLongChange()
      if (!profile.groups.some((group) => isSameRepo(group, repo))) throw new Error(UNKNOWN_GROUP_MESSAGE)
      return { ...profile, activeGroup: { owner: repo.owner, name: repo.name } }
    })
  }

  /** The owner stays: leaving would delete the network for everyone. So does a network another server uses. */
  private async leaveNetwork(group: Group, login: string): Promise<void> {
    if (isOwnedBy(group, login) || (await this.isNetworkShared(group))) return
    if (!(await this.deps.radmin.leave(group, false))) throw new Error(STILL_IN_NETWORK_MESSAGE)
  }

  async leaveGroup(repo: WorldRepo): Promise<void> {
    const { group, credentials, profile, isActive } = await this.saved.requireGroup(repo)
    this.assertCanGo(isActive)
    // Deleted by its owner, or closed to this account: nothing there can be read or sent, and it must not stay in the list for good.
    if (group.awaitsAccess || (await openGroupAccess(group, credentials).describe())) await this.assertNothingPending(group, credentials)
    await this.leaveNetwork(group, profile.account.login)
    await this.deps.profiles.update((current) => {
      this.assertCanGo(isActive)
      if (accountOf(current, group)?.login !== profile.account.login) throw new Error(GROUP_CHANGED_MESSAGE)
      return withoutGroup(group.driveFolderId ? withDeclinedFolder(current, group.driveFolderId) : current, group)
    })
  }

  private async assertNothingPending(group: Group, credentials: StorageCredentials): Promise<void> {
    await this.assertNoUnsentWorld(group)
    // Even a stale heartbeat can belong to a host that lost the storage while still playing.
    const found = group.awaitsAccess ? undefined : await readLock(openGroupStorage(group, credentials))
    if (found && !found.lock?.movedTo) throw new Error(GROUP_IN_USE_MESSAGE)
  }

  /** The storage goes first: refused there, everything is still as it was. */
  async deleteGroup(repo: WorldRepo): Promise<GroupDeletion> {
    const { group, credentials, profile, isActive } = await this.saved.requireGroup(repo)
    if (!isOwnedBy(group, profile.account.login)) throw new Error(MANAGE_OWNER_ONLY_MESSAGE)
    this.assertCanGo(isActive)
    const access = openGroupAccess(group, credentials)
    if (await access.describe()) await assertNoActiveHost(openGroupStorage(group, credentials))
    this.assertCanGo(isActive)
    this.deletion = group
    try {
      if (isActive) await this.deps.pauseSession()
      if (!(await access.deleteGroup())) return { isAllowed: false }
      const isNetworkGone = await this.deleteNetwork(group)
      const areFilesGone = await this.deps.trashLocalGroup(group).catch((error: unknown) => {
        console.warn('Arquivos do servidor não apagados', error)
        return false
      })
      // Another group may be made under the same name, and it starts without anyone's profile.
      this.publishedProfiles.delete(`${group.owner}/${group.name}`)
      await this.deps.profiles.update((current) => withoutGroup(current, group))
      const leftover = isNetworkGone ? (areFilesGone ? undefined : FILES_LEFT_MESSAGE) : areFilesGone ? NETWORK_LEFT_MESSAGE : BOTH_LEFT_MESSAGE
      return { isAllowed: true, leftover }
    } finally {
      this.deletion = undefined
      if (isActive) await this.deps.resumeSession()
    }
  }

  private async deleteNetwork(group: Group): Promise<boolean> {
    if (await this.isNetworkShared(group)) return true
    return this.deps.radmin.leave(group, true).catch((error: unknown) => {
      console.warn('Rede do servidor não excluída', error)
      return false
    })
  }

  private async isNetworkShared(group: Group): Promise<boolean> {
    const { groups } = await this.deps.profiles.load()
    return groups.some((known) => !isSameRepo(known, group) && known.radminNetwork === group.radminNetwork)
  }

  /** What happens in the group in use only matters when it is the one going. */
  private assertCanGo(isActive: boolean): void {
    if (isActive) this.assertGroupUnused()
    else this.assertNoLongChange()
  }

  private assertGroupUnused(): void {
    if (this.deps.isGroupInUse() || this.mods.isPublishing || this.isMoving || this.isDeleting || this.isJoining) throw new Error(GROUP_IN_USE_MESSAGE)
  }

  /** A change that writes to the group in use for minutes. */
  private assertNoLongChange(): void {
    if (this.isDeleting) throw new Error(DELETING_MESSAGE)
    if (this.isMoving) throw new Error(MOVING_MESSAGE)
    if (this.mods.isPublishing) throw new Error(MODS_BUSY_MESSAGE)
  }

  async renameGroup(repo: WorldRepo, name: string): Promise<void> {
    this.assertNoActiveSession()
    const trimmed = name.trim()
    if (trimmed === '') throw new Error(NAME_REQUIRED_MESSAGE)
    const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    await this.applyRename(group, await renameRepo(group, trimmed, credentials))
  }

  async removeMember(repo: WorldRepo, login: string): Promise<void> {
    // A role still being saved would be read as it was and outlive the member.
    await this.whenSettingsSaved()
    const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const storage = openGroupStorage(group, credentials)
    const [{ operators = [] }, commandAccess] = await Promise.all([requireGroupSettings(storage), readCommandAccess(storage), assertNoActiveHost(storage)])
    if (operators.includes(login.toLowerCase())) await this.setOperator(group, login, false)
    // Kept as a choice, not dropped: a server that already gave the commands takes them back.
    if (chosenCommandAccess(commandAccess, login) === 'always') await this.setCommandAccess(group, login, 'hosting')
    await openGroupAccess(group, credentials).removeMember(login)
  }

  async replaceWorld(repo: WorldRepo, folder: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.saved.requireManagedGroup(repo)
    await this.assertNoUnsentWorld(group)
    await replaceWorld(group, folder, credentials, profile.settings.backupLimit)
    // The imported world brings its own version.
    this.deps.publishGroupInfoChanged({ owner: group.owner, name: group.name })
    await this.deps.resetSyncState(group)
  }

  async deleteWorld(repo: WorldRepo, newWorld: NewWorld): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.saved.requireManagedGroup(repo)
    await this.assertNoUnsentWorld(group)
    // First, so a world never goes without what the next one is to be made of.
    await this.changeGroupSettings(({ serverOptions }) => ({ serverOptions: { ...DEFAULT_SERVER_OPTIONS, ...serverOptions, newWorld: resolveNewWorld(newWorld) } }), repo)
    await deleteWorld(group, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  /** Online means the member's app announces the group on the Radmin network now; this app counts for itself. */
  async listMembers(repo?: WorldRepo): Promise<GroupMember[]> {
    const { credentials, group, profile, isActive } = await this.saved.requireGroup(repo)
    const playerNames = this.deps.beacon.onlinePlayerNames(group)
    if (isActive) playerNames.set(profile.account.login.toLowerCase(), profile.playerName || profile.account.login)
    const storage = openGroupStorage(group, credentials)
    const [settings, accesses, members] = await Promise.all([
      readGroupSettings(storage).catch((error: unknown) => void console.warn('Operadores não lidos', error)),
      readCommandAccess(storage).catch((error: unknown) => void console.warn('Permissões de comandos não lidas', error)),
      openGroupAccess(group, credentials).listMembers()
    ])
    const operators = settings?.operators ?? []
    return Promise.all(
      members.map(async (member) => {
        const announced = playerNames.get(member.login.toLowerCase())
        const isSelf = member.login.toLowerCase() === profile.account.login.toLowerCase()
        const shared = isSelf
          ? { nick: profile.playerName, ...pictureOf(profile) }
          : await readPlayerProfile(storage, member.login).catch((error: unknown) => void console.warn('Perfil de membro não lido', error))
        const isOperator = operators.includes(member.login.toLowerCase())
        const commandAccess = chosenCommandAccess(accesses, member.login) ?? 'hosting'
        return { ...member, isOperator, commandAccess, isOnline: announced !== undefined, playerName: announced ?? shared?.nick, photo: shared?.photo, isGitHubPhoto: shared?.isGitHubPhoto }
      })
    )
  }

  setOperator(repo: WorldRepo, login: string, isOperator: boolean): Promise<void> {
    const changed = login.toLowerCase()
    return this.settingsWrites.run(async () => {
      const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
      if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
      const withRole = ({ operators = [] }: GroupSettings) => {
        const others = operators.filter((operator) => operator !== changed)
        return { operators: isOperator ? [...others, changed] : others }
      }
      const { operators } = await updateGroupSettings(group, withRole, credentials)
      await this.saved.update(group, { operators })
    })
  }

  async setCommandAccess(repo: WorldRepo, login: string, access: CommandAccess): Promise<void> {
    if (!isCommandAccess(access)) throw new Error(INVALID_COMMAND_ACCESS_MESSAGE)
    await this.settingsWrites.run(async () => {
      const { credentials, group } = await this.saved.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
      await writeCommandAccess(openGroupStorage(group, credentials), login, access)
    })
  }

  /** Mods are built for one game version, so it only changes without them. */
  setMinecraftVersion(repo: WorldRepo, minecraftVersion: string): Promise<void> {
    return this.changeGroupSettings(({ mods }) => {
      if (mods) throw new Error(MODS_PIN_VERSION_MESSAGE)
      return { minecraftVersion }
    }, repo)
  }

  setOnlineMode(repo: WorldRepo, isOnlineMode: boolean): Promise<void> {
    return this.changeGroupSettings({ isOnlineMode }, repo)
  }

  setServerOptions(repo: WorldRepo, serverOptions: ServerOptions): Promise<void> {
    return this.changeGroupSettings({ serverOptions }, repo)
  }

  get isSavingSettings(): boolean {
    return this.settingsWrites.isBusy
  }

  whenSettingsSaved(): Promise<void> {
    return this.settingsWrites.whenIdle()
  }

  async listBackups(): Promise<BackupEntry[]> {
    const { credentials, group } = await this.saved.requireActiveGroup()
    const signal = new AbortController().signal
    const [local, remote] = await Promise.all([
      this.deps.backupsDirsOf(group).then(listLocalBackups),
      listCloudBackups(openGroupStorage(group, credentials), signal)
    ])
    return [...local, ...remote].sort((first, second) => (second.createdAt ?? '').localeCompare(first.createdAt ?? ''))
  }

  async deleteLocalBackup(repo: WorldRepo, name: string): Promise<void> {
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!group || !isSameRepo(group, repo)) throw new Error(GROUP_CHANGED_MESSAGE)
    await deleteLocalBackup(await this.deps.backupsDirsOf(group), name)
  }

  async logout(requestedKind?: StorageKind): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    const group = findActiveGroup(await this.deps.profiles.load())
    await this.deps.logout(requestedKind ?? (group ? storageKindOf(group) : 'github'))
  }

  private async changeGroupSettings(change: SettingsChange, repo?: WorldRepo): Promise<void> {
    this.assertNoActiveSession()
    await this.settingsWrites.run(async () => {
      const { credentials, group } = await this.saved.requireManagedRepo(repo)
      await updateGroupSettings(group, change, credentials)
    })
  }

  private async startJoin(repo: StoredRepo, inviteGroup?: Group): Promise<void> {
    const { credentials, profile } = await this.saved.requireSignedIn(storageKindOf(repo))
    this.cancelJoin()
    const { beacon } = this.deps
    this.joinFlow = new JoinFlow({
      credentials,
      request: { login: profile.account.login, playerName: profile.playerName || profile.account.login },
      sendJoinRequest: (target, request) => beacon.sendJoinRequest(target, request),
      stopJoinRequest: () => beacon.stopJoinRequest(),
      isOwnerOnline: (target) => beacon.isOwnerOnline(target),
      isBeaconListening: () => beacon.isListening,
      joinNetwork: (group) => this.deps.radmin.join(group, false),
      publishJoinState: (state) => this.deps.publishJoinState(state),
      onJoined: (group) => this.saved.save(group)
    })
    this.joinFlow.start(repo, inviteGroup)
  }

  private assertNoActiveSession(): void {
    if (this.isMoving) throw new Error(MOVING_MESSAGE)
    if (this.deps.isSessionActive()) throw new Error(SESSION_ACTIVE_MESSAGE)
  }

  /**
   * Local progress not yet sent would be overwritten by a new world, and a group left with it
   * would stay locked for everyone, since its lock waits for that world.
   */
  private async assertNoUnsentWorld(repo: WorldRepo): Promise<void> {
    if (await this.deps.hasUnsentWorld(repo)) throw new Error(UNSENT_WORLD_MESSAGE)
  }

  /** The local server folder follows the new name, so sync state and backups stay with the group. */
  private async applyRename(group: Group, renamed: WorldRepo): Promise<void> {
    if (group.owner === renamed.owner && group.name === renamed.name) return
    await this.relocate(group, { owner: renamed.owner, name: renamed.name })
  }

  private async relocate(group: Group, change: Partial<Group> & WorldRepo): Promise<void> {
    const { groups } = await this.deps.profiles.load()
    // Two groups in one local folder would mix their worlds.
    if (groups.some((known) => !isSameRepo(known, group) && isSameRepo(known, change))) throw new Error(ALREADY_LISTED_MESSAGE)
    await this.deps.moveLocalGroup(group, change)
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => (isSameRepo(known, group) ? { ...known, ...change } : known)),
      activeGroup: profile.activeGroup && isSameRepo(profile.activeGroup, group) ? { owner: change.owner, name: change.name } : profile.activeGroup
    }))
  }
}
