import type {
  BackupEntry,
  CreateGroupRequest,
  Group,
  GroupInfo,
  GroupMember,
  GroupSettings,
  JoinState,
  LocalProfile,
  ModLoader,
  ModFile,
  ModPack,
  ModsSource,
  ModsUpdate,
  PcMod,
  PendingInvite,
  ServerOptions,
  StorageKind,
  StoredRepo,
  TransferProgress,
  WorldRepo,
  PendingMod
} from '../../shared/contract'
import { accountOf, accountOfKind, storageKindOf } from '../../shared/storage-account'
import { DEFAULT_SERVER_OPTIONS, withoutLegacyDistances } from '../../shared/initial-states'
import { describeError } from '../../shared/describe-error'
import { isRecentHostStart, isUploadLock } from '../../shared/host-lock'
import type { ServerActivity } from '../../shared/session-phases'
import { assertNoActiveHost, createGroupLease, isHostActive, readLock, redirectMoved } from '../session/host-lease'
import { RouteChooser } from '../session/route-choice'
import { dropPendingMod, markPendingFailure, queueMods, readPendingMods } from '../mods/pending-mods'
import { findActiveGroup, canManage, isOwnedBy, isSameRepo, repoKey } from '../../shared/world-repo'
import { addedFiles, addJarsToPack, applyAddedUpdates, composePack, emptyPack, findAddedUpdates, removeFromPack, separateFromPack, type ModGroup } from '../mods/added-mods'
import { findLatestRelease } from '../mods/curseforge-pack'
import { isComparableSignature, readModsSignature } from '../mods/mods-signature'
import { listPcMods } from '../mods/pc-mods'
import { publishCurseForgePack, publishPackArchive } from '../mods/publish-curseforge'
import { findNewerRelease, findPackFolder, packTitle, readInstalledModpack } from '../mods/detect-modpack'
import { findGameFolder } from '../mods/game-folder'
import { readPlacedMods } from '../mods/launcher-copies'
import { listLauncherModFolders } from '../mods/local-mod-finder'
import { detectPackLoader } from '../mods/pack-loader-version'
import { ModUpload } from '../mods/mod-upload'
import { publishMods } from '../mods/publish-mods'
import type { ProfileStore } from '../account/profile-store'
import type { GroupBeacon } from '../lan/group-beacon'
import { listOwnGroups, openGroupAccess, openGroupStorage, resolveGroupRepo, type StorageCredentials } from '../group-storage/open-group-storage'
import { SESSION_ACTIVE_MESSAGE, type RemoteActivityObservation } from '../session/session-controller'
import type { RadminNetworks } from '../setup/radmin-network'
import { pictureOf } from '../../shared/picture'
import { SerialQueue } from '../storage/serial-queue'
import { publishPlayerProfile, readPlayerProfile, type PlayerProfile } from './player-profiles'
import { createGroup } from './create-group'
import { readGroupSettings, requireGroupSettings, updateGroupSettings } from './group-settings'
import { decodeInvite, encodeInvite } from './invite-code'
import { JoinFlow } from './join-flow'
import { earlierPlacesOf, moveGroup } from './move-group'
import { renameRepo } from './rename-repo'
import { deleteWorld, replaceWorld } from './replace-world'
import { deleteLocalBackup, listCloudBackups, listLocalBackups } from './world-backups'

const LOGIN_REQUIRED_MESSAGES: Record<StorageKind, string> = { github: 'Entre com o GitHub primeiro', 'google-drive': 'Entre com o Google primeiro' }
const NO_GROUP_MESSAGE = 'Sem grupo'
const OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode mudar a rede'
const MANUAL_JOIN_MESSAGE = 'Entre na rede pelo Radmin'
const GROUP_CHANGED_MESSAGE = 'O grupo mudou. Confira a seleção.'
const GROUP_IN_USE_MESSAGE = 'Grupo em uso'
const REPO_REFERENCE = /^([a-z\d-]+)\/([a-z\d_-][a-z\d_.-]*)$/i
const MANUAL_PASSWORD_MESSAGE = 'Não mudei a senha no Radmin'
const UNKNOWN_GROUP_MESSAGE = 'Grupo não encontrado'
const MANAGE_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode fazer isso'
const NAME_REQUIRED_MESSAGE = 'Digite um nome'
const OWNER_STAYS_MESSAGE = 'O dono não sai do grupo'
const UNSENT_WORLD_MESSAGE = 'Envie o mundo pendente antes'
const LOGIN_REQUIRED_FOR_INVITE_MESSAGE = 'Diga quem convidar'
const MODS_PIN_VERSION_MESSAGE = 'Remova os mods antes'
const MANAGERS_ONLY_MESSAGE = 'Só o dono ou um operador'
const MODS_BUSY_MESSAGE = 'Já há um envio de mods'
const MOVE_START: TransferProgress = { doneBytes: 0, totalBytes: 0 }
const MOVING_MESSAGE = 'O grupo está mudando de lugar'
const ALREADY_LISTED_MESSAGE = 'Esse grupo já está na lista'
const NO_PACK_MESSAGE = 'O grupo não tem mods'

interface PackRequest {
  signal: AbortSignal
  /** What the group has now. */
  current?: ModPack
  group: Group
  credentials: StorageCredentials
  minecraftVersion: string
  onProgress: (progress: TransferProgress) => void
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
  resumeSession(): Promise<void>
  /** Closes the session on the group first, since it reads and writes that folder. */
  moveLocalGroup(from: WorldRepo, to: WorldRepo): Promise<void>
}

interface SignedIn {
  credentials: StorageCredentials
  /** The account is the one that reaches the group. */
  profile: LocalProfile & Required<Pick<LocalProfile, 'account'>>
  group?: Group
}

interface ModsChange extends PackRequest {
  mods?: ModPack
  installedModsDir: string
}

interface PendingUpdate {
  update: ModsUpdate
  apply(): Promise<void>
}

const asAdded = (file: ModFile): ModFile => ({ ...file, isAdded: true })

export class GroupService {
  private joinFlow?: JoinFlow
  private isChangingMods = false
  private manualUpload?: ModUpload
  private move?: { abort: AbortController; done: Promise<void> }
  private refresh?: Promise<void>

  get isPublishingMods(): boolean {
    return this.isChangingMods || !!this.manualUpload
  }

  get isMoving(): boolean {
    return this.move !== undefined
  }
  private readonly publishedProfiles = new Map<string, string>()
  // In order, so an older picture never lands after a newer one.
  private readonly profileQueue = new SerialQueue()
  // Every write of the mod list reads it first, so two at once would undo one another.
  private readonly modsQueue = new SerialQueue()
  private readonly activityChecks = new Map<string, Promise<ServerActivity>>()

  constructor(private readonly deps: GroupServiceDeps) {}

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
      if (!this.isJoining) this.startJoin(repo, group).catch((error: unknown) => console.warn('Entrada no novo lugar do grupo não pedida', error))
      return
    }
    const isOwner = isOwnedBy(group, account.login)
    this.deps.beacon.announce({ repo, radminNetwork: group.radminNetwork, playerName, isOwner, login: account.login })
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
      console.warn('Perfil não publicado no grupo', error)
    })
  }

  async listWorldRepos(kind: StorageKind): Promise<WorldRepo[]> {
    return listOwnGroups((await this.requireSignedIn(kind)).credentials)
  }

  async createGroup(request: CreateGroupRequest): Promise<string> {
    const { credentials, profile } = await this.requireSignedIn(request.storage)
    const group = await createGroup(request, profile.account.login, credentials)
    await this.saveGroup(group)
    // Created now, so the invite code works as soon as it is shared; opening the server tries again if this fails.
    this.deps.radmin.join(group, true).catch((error: unknown) => console.warn('Rede do grupo não criada', error))
    return encodeInvite(group)
  }

  async moveGroup(repo: WorldRepo, kind: StorageKind): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group, profile } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    if (storageKindOf(group) === kind) return
    const destination = await this.requireSignedIn(kind)
    await this.assertNoUnsentWorld(group)
    this.assertGroupUnused()
    const abort = new AbortController()
    const run = async (): Promise<void> => {
      try {
        this.deps.publishMoveProgress(MOVE_START)
        await this.deps.pauseSession()
        const target = await this.openMoveTarget(group, kind, destination)
        const onProgress = (progress: TransferProgress) => this.deps.publishMoveProgress(progress)
        const { login } = profile.account
        const moved = await moveGroup({ group, credentials, login, playerName: profile.playerName, to: { repo: target, credentials: destination.credentials }, onProgress, signal: abort.signal })
        await this.redirectEarlierPlaces(group, moved)
        await this.followMove(group, moved)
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
    const target = await resolveGroupRepo({ mode: 'new', name: group.name }, profile.account.login, credentials)
    await this.updateSavedGroup(group, { moveTarget: target })
    return target
  }

  private async redirectEarlierPlaces(group: Group, moved: Group): Promise<void> {
    for (const place of group.movedFrom ?? []) {
      try {
        const credentials = await this.deps.loadCredentials(storageKindOf(place))
        if (credentials) await redirectMoved(openGroupStorage(place, credentials), encodeInvite(moved))
      } catch (error) {
        // Whoever is still there goes through the stops in between instead.
        console.warn('Lugar antigo do grupo não atualizado', error)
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

  async readInviteCode(): Promise<string> {
    return encodeInvite((await this.requireActiveGroup()).group)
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
    const { credentials, profile } = await this.requireSignedIn('github')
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
      const { credentials, group } = await this.requireSignedIn()
      if (!group) throw new Error(NO_GROUP_MESSAGE)
      await openGroupAccess(group, credentials).addMember(login)
    }
    this.deps.beacon.answerJoinRequest(login, isAccepted)
  }

  async joinRadmin(): Promise<void> {
    const { group, profile } = await this.requireActiveGroup()
    const isReady = await this.deps.radmin.join(group, isOwnedBy(group, profile.account.login))
    if (!isReady) throw new Error(MANUAL_JOIN_MESSAGE)
  }

  async updateRadmin(repo: WorldRepo, radminNetwork: string, radminPassword: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireOwnedGroup(OWNER_ONLY_MESSAGE, repo)
    this.assertGroupUnused()
    if (await readLock(openGroupStorage(group, credentials))) throw new Error(GROUP_IN_USE_MESSAGE)
    const next = { radminNetwork, radminPassword }
    const isRenamed = radminNetwork !== group.radminNetwork
    // Radmin goes first, so a failure there leaves the group pointing at a network that still works.
    if (isRenamed) {
      if (!(await this.deps.radmin.join(next, true))) throw new Error(MANUAL_JOIN_MESSAGE)
    } else if (radminPassword !== group.radminPassword && !(await this.deps.radmin.changePassword(next))) {
      throw new Error(MANUAL_PASSWORD_MESSAGE)
    }
    await updateGroupSettings(group, next, credentials)
    await this.updateSavedGroup(group, next)
  }

  /** Members learn about a network, name or place the owner changed the next time the app opens. */
  refreshGroupSettings(): Promise<void> {
    this.refresh ??= this.readGroupChanges().finally(() => (this.refresh = undefined))
    return this.refresh
  }

  private async readGroupChanges(): Promise<void> {
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!group || this.isMoving) return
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
      if (!isSame) await this.updateSavedGroup(group, { radminNetwork, radminPassword, operators })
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

  async leaveGroup(repo: WorldRepo): Promise<void> {
    const { group, credentials, profile } = await this.requireSignedIn()
    if (!repo || !group || !isSameRepo(group, repo)) throw new Error(GROUP_CHANGED_MESSAGE)
    this.assertGroupUnused()
    await this.assertNoUnsentWorld(group)
    // Even a stale heartbeat can belong to a host that lost the storage while still playing.
    const found = group.awaitsAccess ? undefined : await readLock(openGroupStorage(group, credentials))
    if (found && !found.lock?.movedTo) throw new Error(GROUP_IN_USE_MESSAGE)
    await this.deps.profiles.update((current) => {
      this.assertGroupUnused()
      if (accountOf(current, group)?.login !== profile.account.login || findActiveGroup(current) !== group) throw new Error(GROUP_CHANGED_MESSAGE)
      const groups = current.groups.filter((known) => !isSameRepo(known, group))
      return { ...current, groups, activeGroup: groups[0] && { owner: groups[0].owner, name: groups[0].name } }
    })
  }

  private assertGroupUnused(): void {
    if (this.deps.isGroupInUse() || this.isPublishingMods || this.isMoving || this.isJoining) throw new Error(GROUP_IN_USE_MESSAGE)
  }

  /** A change that writes to the group in use for minutes. */
  private assertNoLongChange(): void {
    if (this.isMoving) throw new Error(MOVING_MESSAGE)
    if (this.isPublishingMods) throw new Error(MODS_BUSY_MESSAGE)
  }

  async renameGroup(repo: WorldRepo, name: string): Promise<void> {
    this.assertNoActiveSession()
    const trimmed = name.trim()
    if (trimmed === '') throw new Error(NAME_REQUIRED_MESSAGE)
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    await this.applyRename(group, await renameRepo(group, trimmed, credentials))
  }

  async removeMember(repo: WorldRepo, login: string): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const { operators = [] } = await requireGroupSettings(openGroupStorage(group, credentials))
    await assertNoActiveHost(openGroupStorage(group, credentials))
    if (operators.includes(login.toLowerCase())) await this.setOperator(group, login, false)
    await openGroupAccess(group, credentials).removeMember(login)
  }

  async replaceWorld(repo: WorldRepo, folder: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireManagedGroup(repo)
    await this.assertNoUnsentWorld(group)
    await replaceWorld(group, folder, credentials, profile.settings.backupLimit)
    // The imported world brings its own version.
    this.deps.publishGroupInfoChanged({ owner: group.owner, name: group.name })
    await this.deps.resetSyncState(group)
  }

  async deleteWorld(repo: WorldRepo): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireManagedGroup(repo)
    await this.assertNoUnsentWorld(group)
    await deleteWorld(group, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  /** Online means the member's app announces the group on the Radmin network now; this app counts for itself. */
  async listMembers(repo?: WorldRepo): Promise<GroupMember[]> {
    const { credentials, group, profile, isActive } = await this.requireGroup(repo)
    const playerNames = this.deps.beacon.onlinePlayerNames(group)
    if (isActive) playerNames.set(profile.account.login.toLowerCase(), profile.playerName)
    const storage = openGroupStorage(group, credentials)
    const [settings, members] = await Promise.all([
      readGroupSettings(storage).catch((error: unknown) => void console.warn('Operadores não lidos', error)),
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
        return { ...member, isOperator, isOnline: announced !== undefined, playerName: announced ?? shared?.nick, photo: shared?.photo, isGitHubPhoto: shared?.isGitHubPhoto }
      })
    )
  }

  async addMember(login: string): Promise<void> {
    const trimmed = login.trim()
    if (trimmed === '') throw new Error(LOGIN_REQUIRED_FOR_INVITE_MESSAGE)
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    await openGroupAccess(group, credentials).addMember(trimmed)
  }

  async listInvites(): Promise<PendingInvite[]> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    return openGroupAccess(group, credentials).listInvites()
  }

  async reinvite(login: string): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    await openGroupAccess(group, credentials).reinvite(login)
  }

  async setOperator(repo: WorldRepo, login: string, isOperator: boolean): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE, repo)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const { operators = [] } = await requireGroupSettings(openGroupStorage(group, credentials))
    const others = operators.filter((operator) => operator !== login.toLowerCase())
    const next = isOperator ? [...others, login.toLowerCase()] : others
    await updateGroupSettings(group, { operators: next }, credentials)
    await this.updateSavedGroup(group, { operators: next })
  }

  /** Mods are built for one game version, so it only changes without them. */
  async setMinecraftVersion(minecraftVersion: string): Promise<void> {
    const { credentials, group } = await this.requireActiveGroup()
    const { mods } = await requireGroupSettings(openGroupStorage(group, credentials))
    if (mods) throw new Error(MODS_PIN_VERSION_MESSAGE)
    return this.changeGroupSettings({ minecraftVersion }, group)
  }

  cancelModUpload(id: string): void {
    this.manualUpload?.cancel(id)
  }

  async runModUpload(send: (upload: ModUpload) => Promise<void>): Promise<void> {
    if (this.isPublishingMods) throw new Error(MODS_BUSY_MESSAGE)
    const upload = new ModUpload(this.deps.publishModUpload)
    this.manualUpload = upload
    try {
      upload.prepare()
      await send(upload)
    } catch (error) {
      if (!upload.signal.aborted) throw error
    } finally {
      this.manualUpload = undefined
      upload.close()
    }
  }

  publishMods(folder: string, expected?: WorldRepo, upload?: ModUpload): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, current, onProgress, signal }) => {
      if (expected && !isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const gameDir = await findGameFolder(folder)
      const loader = await detectPackLoader(gameDir)
      const signature = await readModsSignature(folder)
      const placed = await readPlacedMods(gameDir)
      const ofGroup = current?.files.filter((file) => placed.has(file.name)) ?? []
      const skippedMods = new Set(ofGroup.map((file) => file.name))
      const mods = await publishMods({ repo: group, credentials, folder, skippedMods, loader, minecraftVersion, onProgress, signal })
      return { mods, source: { kind: 'folder', folder, loader, signature }, added: ofGroup.filter((file) => !file.isAdded).map(asAdded) }
    }, upload)
  }

  private followPack(expected: WorldRepo, slug: string): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const { pack, release } = await publishCurseForgePack({
        repo: group,
        credentials,
        slug,
        minecraftVersion,
        digestCachePath: this.deps.modDigestCachePath,
        signal
      })
      return { mods: pack, source: { kind: 'curseforge', slug, fileId: release.fileId } }
    })
  }

  private publishPack(build: (request: PackRequest) => Promise<{ mods: ModPack; source?: ModsSource; added?: ModFile[] }>, upload?: ModUpload): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods: current, onProgress, signal }) => {
      const { mods, source, added: separated = [] } = await build({ group, credentials, minecraftVersion, current, onProgress, signal })
      signal.throwIfAborted()
      const added = [...(current ? addedFiles(current) : []), ...separated]
      const composed = await composePack({ repo: group, credentials, minecraftVersion, installedModsDir, signal }, mods, added)
      upload?.commit()
      await this.changeGroupSettings({ mods: composed }, group)
      await this.updateSavedGroup(group, { modsSource: source })
    }, upload)
  }

  /** One change to the mod list at a time: each one starts from what the last left. */
  private async changeMods(change: (request: ModsChange) => Promise<void>, upload?: ModUpload): Promise<void> {
    this.assertNoActiveSession()
    if (this.isChangingMods || this.manualUpload !== upload) throw new Error(MODS_BUSY_MESSAGE)
    upload?.prepare()
    const signal = upload?.signal ?? new AbortController().signal
    this.isChangingMods = true
    const onProgress = (progress: TransferProgress) => this.deps.publishModsProgress(progress)
    try {
      await this.modsQueue.run(async () => {
        const { credentials, group } = await this.requireManagedGroup()
        const { minecraftVersion, mods } = await requireGroupSettings(openGroupStorage(group, credentials), signal)
        const installedModsDir = this.deps.installedModsDirOf(group)
        signal.throwIfAborted()
        await change({ group, credentials, minecraftVersion, mods, installedModsDir, onProgress, signal })
        this.deps.publishGroupInfoChanged({ owner: group.owner, name: group.name })
      })
    } catch (error) {
      if (!signal.aborted) console.warn('Mods não enviados', error)
      throw error
    } finally {
      this.isChangingMods = false
      this.deps.publishModsProgress(undefined)
    }
  }

  async addMods(paths: string[], upload: ModUpload): Promise<void> {
    const { group, credentials } = await this.requireManagedGroup()
    if (await this.isServerOpen(group, credentials, upload.signal)) {
      upload.commit()
      return queueMods(this.deps.pendingModsPathOf(group), paths)
    }
    await this.sendMods(group, paths, upload)
  }

  async listPendingMods(): Promise<PendingMod[]> {
    const { group } = await this.requireActiveGroup()
    return readPendingMods(this.deps.pendingModsPathOf(group))
  }

  async removePendingMod(path: string): Promise<void> {
    const { group } = await this.requireActiveGroup()
    await dropPendingMod(this.deps.pendingModsPathOf(group), path)
  }

  /** Sends what waited for the server to close, one file at a time. True when something went up. */
  async sendPendingMods(): Promise<boolean> {
    const { group, credentials, profile } = await this.requireSignedIn()
    if (!group || !canManage(group, profile.account.login) || this.isPublishingMods) return false
    const list = this.deps.pendingModsPathOf(group)
    let hasSent = false
    for (const { path } of await readPendingMods(list)) {
      if (await this.isServerOpen(group, credentials)) break
      try {
        await this.sendMods(group, [path])
        await dropPendingMod(list, path)
        hasSent = true
      } catch (error) {
        // A server that opened meanwhile is not the file's fault.
        if (await this.isServerOpen(group, credentials)) break
        await markPendingFailure(list, path, describeError(error))
      }
    }
    return hasSent
  }

  private async isServerOpen(group: Group, credentials: StorageCredentials, signal?: AbortSignal): Promise<boolean> {
    return this.deps.isSessionActive() || isHostActive(openGroupStorage(group, credentials), signal)
  }

  /** A zip is a whole pack and goes first, so the jars picked with it land on top. */
  private async sendMods(expected: WorldRepo, paths: string[], upload?: ModUpload): Promise<void> {
    const archives = paths.filter((path) => path.toLowerCase().endsWith('.zip'))
    const jars = paths.filter((path) => !archives.includes(path))
    for (const archive of archives) await this.addPackArchive(expected, archive, upload)
    if (jars.length === 0) return
    await this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const pack = mods ?? (await emptyPack(jars[0], minecraftVersion))
      const next = await addJarsToPack({ repo: group, credentials, minecraftVersion, installedModsDir, signal }, pack, jars)
      upload?.commit()
      await this.changeGroupSettings({ mods: next }, group)
    }, upload)
  }

  private addPackArchive(expected: WorldRepo, path: string, upload?: ModUpload): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, signal }) => {
      if (!isSameRepo(group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
      const request = { repo: group, credentials, minecraftVersion, digestCachePath: this.deps.modDigestCachePath, signal }
      return { mods: await publishPackArchive(path, request) }
    }, upload)
  }

  removeAddedMod(sha1: string): Promise<void> {
    return this.changeAddedMods(async (target, pack) => {
      const next = await removeFromPack(target, pack, sha1)
      // With nothing left the group is vanilla again, and its version can change.
      return next.files.length === 0 ? undefined : next
    })
  }

  /** Only read when the server next opens, so it is taken even while one is running. */
  setModGameOnly(sha1: string, isGameOnly: boolean): Promise<void> {
    return this.modsQueue.run(async () => {
      const { credentials, group } = await this.requireManagedGroup()
      const { mods } = await requireGroupSettings(openGroupStorage(group, credentials))
      if (!mods) throw new Error(NO_PACK_MESSAGE)
      const files = mods.files.map((file) => (file.sha1 === sha1 ? { ...file, isGameOnly } : file))
      await updateGroupSettings(group, { mods: { ...mods, files } }, credentials)
    })
  }

  private changeAddedMods(compose: (target: ModGroup, pack: ModPack) => Promise<ModPack | undefined>): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods }) => {
      if (!mods) throw new Error(NO_PACK_MESSAGE)
      await this.changeGroupSettings({ mods: await compose({ repo: group, credentials, minecraftVersion, installedModsDir }, mods) }, group)
    })
  }

  async listPcMods(): Promise<PcMod[]> {
    const { credentials, group } = await this.requireManagedGroup()
    const { minecraftVersion, mods } = await requireGroupSettings(openGroupStorage(group, credentials))
    return listPcMods(mods, minecraftVersion)
  }

  /** The mods added one by one stay; without any, the group goes back to vanilla. */
  async removePack(): Promise<void> {
    await this.changeMods(async ({ mods, group }) => {
      if (!mods) return
      const added = addedFiles(mods)
      const kept = { loader: mods.loader, loaderVersion: mods.loaderVersion, files: added }
      await this.changeGroupSettings({ mods: added.length === 0 ? undefined : kept }, group)
      await this.updateSavedGroup(group, { modsSource: undefined })
    })
  }

  /** Only tells: the owner decides when the group changes. */
  async checkModsUpdate(): Promise<ModsUpdate | undefined> {
    return (await this.findModsUpdate())?.update
  }

  async updateMods(): Promise<void> {
    await (await this.findModsUpdate())?.apply()
  }

  private async findModsUpdate(): Promise<PendingUpdate | undefined> {
    const { group, profile } = await this.requireSignedIn()
    if (!group || !canManage(group, profile.account.login)) return undefined
    // The pack first: it may bring what was added by hand.
    return (await this.findPackUpdate(group)) ?? this.findAddedModsUpdate(group)
  }

  private async findPackUpdate(group: Group): Promise<PendingUpdate | undefined> {
    const source = group.modsSource
    if (!source) return undefined
    const newer =
      source.kind === 'folder'
        ? await findNewerRelease(source.folder)
        : { slug: source.slug, release: await findLatestRelease(source.slug) }
    if (newer && !(source.kind === 'curseforge' && source.fileId === newer.release.fileId)) {
      const version = newer.release.fileName.replace(/\.zip$/i, '')
      return { update: { version }, apply: () => this.followPack(group, newer.slug) }
    }
    if (source.kind === 'folder' && !isComparableSignature(source.signature)) {
      await this.rememberPackFolder(group, source.folder, source.loader)
    }
    if (source.kind === 'folder' && isComparableSignature(source.signature) && (await readModsSignature(source.folder)) !== source.signature) {
      return { update: { version: 'Pasta alterada' }, apply: () => this.publishMods(source.folder, group) }
    }
    return undefined
  }

  /** Mods added to the group that an earlier version took for the pack's, for having put them in its folder. */
  private async findSwallowedMods(group: Group, folder: string): Promise<ModFile[]> {
    const placed = await readPlacedMods(await findGameFolder(folder))
    if (placed.size === 0) return []
    const { credentials } = await this.requireSignedIn()
    const { mods } = await requireGroupSettings(openGroupStorage(group, credentials))
    return mods?.files.filter((file) => !file.isAdded && placed.has(file.name)) ?? []
  }

  /** Undone without asking: the player never chose it. While a server is open it waits for the next look. */
  async separateSwallowedMods(): Promise<void> {
    const { group, profile, credentials } = await this.requireSignedIn()
    if (group?.modsSource?.kind !== 'folder' || !canManage(group, profile.account.login) || this.isPublishingMods) return
    const { folder } = group.modsSource
    if ((await this.findSwallowedMods(group, folder)).length === 0 || (await this.isServerOpen(group, credentials))) return
    const serverMods = await this.deps.readLastServerMods(group)
    await this.changeAddedMods(async (target, pack) => {
      if (!isSameRepo(target.repo, group)) throw new Error(GROUP_CHANGED_MESSAGE)
      return separateFromPack(target, pack, await this.findSwallowedMods(group, folder), serverMods)
    })
    console.log('Mods adicionados separados do pack')
  }

  private async findAddedModsUpdate(group: Group): Promise<PendingUpdate | undefined> {
    const { credentials } = await this.requireSignedIn()
    const { mods, minecraftVersion } = await requireGroupSettings(openGroupStorage(group, credentials))
    const updates = mods ? await findAddedUpdates(mods, minecraftVersion) : []
    if (updates.length === 0) return undefined
    const version = updates.length === 1 ? updates[0].file.name.replace(/\.jar$/i, '') : `${updates.length} mods`
    return { update: { version }, apply: () => this.changeAddedMods((target, pack) => {
      if (!isSameRepo(target.repo, group)) throw new Error(GROUP_CHANGED_MESSAGE)
      return applyAddedUpdates(target, pack, updates)
    }) }
  }

  setOnlineMode(isOnlineMode: boolean): Promise<void> {
    return this.changeGroupSettings({ isOnlineMode })
  }

  setServerOptions(serverOptions: ServerOptions): Promise<void> {
    return this.changeGroupSettings({ serverOptions })
  }

  async listBackups(): Promise<BackupEntry[]> {
    const { credentials, group } = await this.requireActiveGroup()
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

  async getGroupActivity(repo: WorldRepo): Promise<ServerActivity> {
    const membership = await this.requireGroup(repo)
    const key = `${membership.profile.account.login.toLowerCase()}/${repoKey(membership.group)}`
    const pending = this.activityChecks.get(key)
    if (pending) return pending
    const check = this.readGroupActivity(membership).finally(() => this.activityChecks.delete(key))
    this.activityChecks.set(key, check)
    return check
  }

  private async readGroupActivity({ credentials, group, profile }: SignedIn & { group: Group }): Promise<ServerActivity> {
    const observe = this.deps.observeRemoteActivity(group)
    const lease = createGroupLease(openGroupStorage(group, credentials), profile.account.login)
    const lock = await lease.findRemoteHost().catch((error: unknown) => {
      console.warn('Atividade do grupo não lida', error)
      return 'unavailable' as const
    })
    if (lock === 'unavailable') {
      observe(lock)
      return 'unreachable'
    }
    if (!lock) {
      observe()
      return 'closed'
    }
    if (isUploadLock(lock)) {
      observe({ lock, players: [], isReachable: true, isStarting: false })
      return 'transferring'
    }
    if (lock.closeRequestedBy) {
      observe({ lock, players: [], isReachable: true, isStarting: false })
      return 'stopping'
    }
    const route = await new RouteChooser().find(lock).catch(() => undefined)
    const isStarting = !route && isRecentHostStart(lock)
    observe({ lock, players: route?.players ?? [], isReachable: Boolean(route), isStarting })
    if (!route) return isStarting ? 'starting' : 'unreachable'
    return 'open'
  }

  async getGroupInfo(repo?: WorldRepo): Promise<GroupInfo> {
    const { credentials, group } = await this.requireGroup(repo)
    const storage = openGroupStorage(group, credentials)
    const settings = await requireGroupSettings(storage)
    return {
      minecraftVersion: settings.minecraftVersion,
      loader: settings.mods?.loader,
      isOnlineMode: settings.isOnlineMode ?? true,
      serverOptions: withoutLegacyDistances({ ...DEFAULT_SERVER_OPTIONS, ...settings.serverOptions }),
      mods: settings.mods && {
        name: settings.mods.name ?? (await this.localPackName(group, settings.mods)),
        count: settings.mods.files.filter((file) => !file.isAdded).length,
        added: addedFiles(settings.mods)
          .filter((file) => !file.isDependency)
          .map(({ name, title, sha1, isGameOnly = false }) => ({ name: title ?? name.replace(/\.jar$/i, ''), fileName: name, sha1, isGameOnly }))
      },
      owner: group.owner
    }
  }

  /** For a pack published before names were kept: only a PC that has it installed can still tell. */
  private async localPackName(group: Group, mods: ModPack): Promise<string | undefined> {
    try {
      const { modsSource } = group
      if (modsSource?.kind === 'curseforge') return undefined
      if (modsSource) {
        const installed = await readInstalledModpack(modsSource.folder)
        return installed && packTitle(installed)
      }
      const packNames = mods.files.filter((file) => !file.isAdded).map((file) => file.name)
      const found = await findPackFolder(packNames, await listLauncherModFolders())
      if (!found) return undefined
      await this.rememberPackFolder(group, found.folder, mods.loader)
      return packTitle(found.pack)
    } catch (error) {
      console.warn('Nome do pack não lido', error)
      return undefined
    }
  }

  /** With the folder known, the app can tell when the pack has an update. */
  private async rememberPackFolder(group: Group, folder: string, loader: ModLoader): Promise<void> {
    const modsSource: ModsSource = { kind: 'folder', folder, loader, signature: await readModsSignature(folder) }
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => (isSameRepo(known, group) ? { ...known, modsSource } : known))
    }))
  }

  async logout(requestedKind?: StorageKind): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    const group = findActiveGroup(await this.deps.profiles.load())
    await this.deps.logout(requestedKind ?? (group ? storageKindOf(group) : 'github'))
  }

  private async changeGroupSettings(change: Partial<GroupSettings>, expected?: WorldRepo): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireManagedGroup(expected)
    await updateGroupSettings(group, change, credentials)
  }

  private async startJoin(repo: StoredRepo, inviteGroup?: Group): Promise<void> {
    const { credentials, profile } = await this.requireSignedIn(storageKindOf(repo))
    this.cancelJoin()
    const { beacon } = this.deps
    this.joinFlow = new JoinFlow({
      credentials,
      request: { login: profile.account.login, playerName: profile.playerName },
      sendJoinRequest: (target, request) => beacon.sendJoinRequest(target, request),
      stopJoinRequest: () => beacon.stopJoinRequest(),
      isOwnerOnline: (target) => beacon.isOwnerOnline(target),
      isBeaconListening: () => beacon.isListening,
      joinNetwork: (group) => this.deps.radmin.join(group, false),
      publishJoinState: (state) => this.deps.publishJoinState(state),
      onJoined: (group) => this.saveGroup(group)
    })
    this.joinFlow.start(repo, inviteGroup)
  }

  /** With the account of the group in use, unless another kind is asked for. */
  private async requireSignedIn(requestedKind?: StorageKind): Promise<SignedIn> {
    const profile = await this.deps.profiles.load()
    const group = findActiveGroup(profile)
    const kind = requestedKind ?? (group ? storageKindOf(group) : 'github')
    const credentials = await this.deps.loadCredentials(kind)
    const account = accountOfKind(profile, kind)
    if (!credentials || !account) throw new Error(LOGIN_REQUIRED_MESSAGES[kind])
    return { credentials, profile: { ...profile, account }, group }
  }

  private async requireActiveGroup(expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireSignedIn()
    if (!signedIn.group) throw new Error(NO_GROUP_MESSAGE)
    if (expected && !isSameRepo(signedIn.group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
    return { ...signedIn, group: signedIn.group }
  }

  /** A saved group by repo, or the active one when no repo is given. */
  private async requireGroup(repo?: WorldRepo): Promise<SignedIn & { group: Group; isActive: boolean }> {
    const { groups, activeGroup } = await this.deps.profiles.load()
    const group = findActiveGroup({ groups, activeGroup: repo ?? activeGroup })
    if (!group) throw new Error(repo ? UNKNOWN_GROUP_MESSAGE : NO_GROUP_MESSAGE)
    const signedIn = await this.requireSignedIn(storageKindOf(group))
    return { ...signedIn, group, isActive: signedIn.group !== undefined && isSameRepo(signedIn.group, group) }
  }

  private async requireOwnedGroup(notOwnerMessage: string, expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireActiveGroup(expected)
    if (!isOwnedBy(signedIn.group, signedIn.profile.account.login)) throw new Error(notOwnerMessage)
    return signedIn
  }

  /** Operators are read from the storage each time, so a role taken back stops working at once. */
  private async requireManagedGroup(expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireActiveGroup(expected)
    const { credentials, profile, group } = signedIn
    if (isOwnedBy(group, profile.account.login)) return signedIn
    const { operators } = await requireGroupSettings(openGroupStorage(group, credentials))
    if (!canManage({ ...group, operators }, profile.account.login)) throw new Error(MANAGERS_ONLY_MESSAGE)
    return signedIn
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

  private async updateSavedGroup(repo: WorldRepo, change: Partial<Group>): Promise<void> {
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => isSameRepo(known, repo) ? { ...known, ...change } : known)
    }))
  }

  private async saveGroup(group: Group): Promise<void> {
    await this.deps.profiles.update((profile) => {
      const isKnown = profile.groups.some((known) => isSameRepo(known, group))
      const merge = (known: Group): Group => (isSameRepo(known, group) ? { ...known, ...group, awaitsAccess: undefined } : known)
      const groups = isKnown ? profile.groups.map(merge) : [...profile.groups, group]
      return { ...profile, groups, activeGroup: { owner: group.owner, name: group.name } }
    })
  }
}
