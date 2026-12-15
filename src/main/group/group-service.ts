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
  ModPack,
  ModsSource,
  ModsUpdate,
  PcMod,
  PendingInvite,
  ServerOptions,
  TransferProgress,
  WorldRepo,
  PendingMod
} from '../../shared/contract'
import { DEFAULT_SERVER_OPTIONS } from '../../shared/initial-states'
import { describeError } from '../../shared/describe-error'
import { isHostActive } from '../session/host-lease'
import { dropPendingMod, markPendingFailure, queueMods, readPendingMods } from '../mods/pending-mods'
import { findActiveGroup, canManage, isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { addedFiles, addJarsToPack, applyAddedUpdates, composePack, emptyPack, findAddedUpdates, removeFromPack, type ModGroup } from '../mods/added-mods'
import { findLatestRelease } from '../mods/curseforge-pack'
import { isComparableSignature, readModsSignature } from '../mods/mods-signature'
import { listPcMods } from '../mods/pc-mods'
import { publishCurseForgePack, publishPackArchive } from '../mods/publish-curseforge'
import { findNewerRelease, findPackFolder, packTitle, readInstalledModpack } from '../mods/detect-modpack'
import { findGameFolder } from '../mods/game-folder'
import { listLauncherModFolders } from '../mods/local-mod-finder'
import { detectPackLoader } from '../mods/pack-loader-version'
import { publishMods } from '../mods/publish-mods'
import type { ProfileStore } from '../account/profile-store'
import type { GroupBeacon } from '../lan/group-beacon'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { fetchRepoSummary } from '../github/repo-summary'
import { SESSION_ACTIVE_MESSAGE } from '../session/session-controller'
import type { RadminNetworks } from '../setup/radmin-network'
import { pictureOf } from '../../shared/picture'
import { SerialQueue } from '../storage/serial-queue'
import { publishPlayerProfile, readPlayerProfile, type PlayerProfile } from './player-profiles'
import { addMember, listInvites, listMembers, reinvite, removeMember } from './collaborators'
import { createGroup, listWorldRepos } from './create-group'
import { readGroupSettings, requireGroupSettings, updateGroupSettings } from './group-settings'
import { decodeInvite, encodeInvite } from './invite-code'
import { JoinFlow } from './join-flow'
import { renameRepo } from './rename-repo'
import { deleteWorld, replaceWorld } from './replace-world'
import { deleteLocalBackup, listGitHubBackups, listLocalBackups } from './world-backups'

const LOGIN_REQUIRED_MESSAGE = 'Entre com o GitHub primeiro'
const NO_GROUP_MESSAGE = 'Sem grupo'
const OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode mudar a rede'
const MANUAL_JOIN_MESSAGE = 'Entre na rede pelo Radmin'
const MANUAL_LEAVE_MESSAGE = 'Não saí da rede do Radmin. Tente de novo para excluir assim mesmo'
const MANUAL_PASSWORD_MESSAGE = 'Não mudei a senha no Radmin'
const UNKNOWN_GROUP_MESSAGE = 'Grupo não encontrado'
const MANAGE_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode fazer isso'
const NAME_REQUIRED_MESSAGE = 'Digite um nome'
const OWNER_STAYS_MESSAGE = 'O dono não sai do grupo'
const UNSENT_WORLD_MESSAGE = 'Envie o mundo pendente antes'
const LOGIN_REQUIRED_FOR_INVITE_MESSAGE = 'Digite o login do GitHub'
const MODS_PIN_VERSION_MESSAGE = 'Remova os mods antes'
const MANAGERS_ONLY_MESSAGE = 'Só o dono ou um operador'
const MODS_BUSY_MESSAGE = 'Já há um envio de mods'
const NO_PACK_MESSAGE = 'O grupo não tem mods'

interface PackRequest {
  group: Group
  credentials: GitHubCredentials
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
  loadCredentials(): Promise<GitHubCredentials | undefined>
  logout(): Promise<void>
  publishJoinState(state: JoinState): void
  /** Where the mods' digests are kept between publishes. */
  modDigestCachePath: string
  pendingModsPathOf(repo: WorldRepo): string
  installedModsDirOf(repo: WorldRepo): string
  /** Undefined once the upload is over. */
  publishModsProgress(progress: TransferProgress | undefined): void
  isSessionActive(): boolean
  resetSyncState(repo: WorldRepo): Promise<void>
  hasUnsentWorld(repo: WorldRepo): Promise<boolean>
  /** The folder in use first, then any other that still holds backups. */
  backupsDirsOf(repo: WorldRepo): Promise<string[]>
  /** Closes the session on the group first, since it reads and writes that folder. */
  moveLocalGroup(from: WorldRepo, to: WorldRepo): Promise<void>
}

interface SignedIn {
  credentials: GitHubCredentials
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

export class GroupService {
  private joinFlow?: JoinFlow
  isPublishingMods = false
  private readonly publishedProfiles = new Map<string, string>()
  // In order, so an older picture never lands after a newer one.
  private readonly profileQueue = new SerialQueue()
  // Every write of the mod list reads it first, so two at once would undo one another.
  private readonly modsQueue = new SerialQueue()

  constructor(private readonly deps: GroupServiceDeps) {}

  /** A request to join lives only in memory, so closing the app would drop it. */
  get isJoining(): boolean {
    return this.joinFlow?.isWaiting ?? false
  }

  /** Keeps the LAN announcement and any pending join in step with the saved profile. */
  applyProfile(profile: LocalProfile, credentials: GitHubCredentials | undefined): void {
    const group = findActiveGroup(profile)
    const { account, playerName } = profile
    if (!account || !credentials) this.cancelJoin()
    if (!group || !account || !credentials) return this.deps.beacon.announce(undefined)
    const repo = { owner: group.owner, name: group.name }
    const isOwner = isOwnedBy(group, account.login)
    this.deps.beacon.announce({ repo, radminNetwork: group.radminNetwork, playerName, isOwner, login: account.login })
    if (playerName) this.shareProfile(repo, credentials, account.login, { nick: playerName, ...pictureOf(profile), skin: profile.skin })
  }

  /** Lets the other members see this player's nick and picture, even while offline. */
  private shareProfile(repo: WorldRepo, credentials: GitHubCredentials, login: string, shared: PlayerProfile): void {
    const key = `${repo.owner}/${repo.name}`
    const version = JSON.stringify([login, shared])
    if (this.publishedProfiles.get(key) === version) return
    this.publishedProfiles.set(key, version)
    this.profileQueue.run(() => publishPlayerProfile(GitHubClient.forRepo(repo, credentials), login, shared)).catch((error: unknown) => {
      this.publishedProfiles.delete(key)
      console.warn('Perfil não publicado no grupo', error)
    })
  }

  async listWorldRepos(): Promise<WorldRepo[]> {
    return listWorldRepos((await this.requireSignedIn()).credentials)
  }

  async createGroup(request: CreateGroupRequest): Promise<string> {
    const { credentials, profile } = await this.requireSignedIn()
    const group = await createGroup(request, profile.account.login, credentials)
    await this.saveGroup(group)
    // Created now, so the invite code works as soon as it is shared; opening the server tries again if this fails.
    this.deps.radmin.join(group, true).catch((error: unknown) => console.warn('Rede do grupo não criada', error))
    return encodeInvite(group)
  }

  async readInviteCode(): Promise<string> {
    return encodeInvite((await this.requireActiveGroup()).group)
  }

  requestJoin(repo: WorldRepo): Promise<void> {
    return this.startJoin(repo)
  }

  requestJoinWithCode(inviteCode: string): Promise<void> {
    const group = decodeInvite(inviteCode)
    return this.startJoin({ owner: group.owner, name: group.name }, group)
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
      await addMember(group, credentials, login)
    }
    this.deps.beacon.answerJoinRequest(login, isAccepted)
  }

  async joinRadmin(): Promise<void> {
    const { group, profile } = await this.requireActiveGroup()
    const isReady = await this.deps.radmin.join(group, isOwnedBy(group, profile.account.login))
    if (!isReady) throw new Error(MANUAL_JOIN_MESSAGE)
  }

  async updateRadmin(radminNetwork: string, radminPassword: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireOwnedGroup(OWNER_ONLY_MESSAGE)
    const next = { radminNetwork, radminPassword }
    const isRenamed = radminNetwork !== group.radminNetwork
    // Radmin goes first, so a failure there leaves the group pointing at a network that still works.
    if (isRenamed) {
      if (!(await this.deps.radmin.join(next, true))) throw new Error(MANUAL_JOIN_MESSAGE)
    } else if (radminPassword !== group.radminPassword && !(await this.deps.radmin.changePassword(next))) {
      throw new Error(MANUAL_PASSWORD_MESSAGE)
    }
    await updateGroupSettings(group, next, credentials)
    await this.saveGroup({ ...group, ...next })
    if (!isRenamed || (await this.isNetworkShared(group))) return
    if (!(await this.deps.radmin.leave(group, true))) console.warn('Rede antiga não excluída no Radmin', group.radminNetwork)
  }

  /** Members learn about a network or name the owner changed the next time the app opens. */
  async refreshGroupSettings(): Promise<void> {
    const credentials = await this.deps.loadCredentials()
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!credentials || !group) return
    // GitHub redirects requests for a renamed repository, so the old name still reaches it.
    const client = GitHubClient.forRepo(group, credentials)
    const settings = await readGroupSettings(client)
    if (settings) {
      const { radminNetwork, radminPassword, operators = [] } = settings
      const isSame = radminNetwork === group.radminNetwork && radminPassword === group.radminPassword && String(operators) === String(group.operators ?? [])
      if (!isSame) await this.saveGroup({ ...group, radminNetwork, radminPassword, operators })
    }
    const summary = await fetchRepoSummary(client)
    if (summary && !this.deps.isSessionActive()) await this.applyRename(group, summary)
  }

  async switchGroup(repo: WorldRepo): Promise<void> {
    this.assertNoActiveSession()
    const { groups } = await this.deps.profiles.load()
    if (!groups.some((group) => isSameRepo(group, repo))) throw new Error(UNKNOWN_GROUP_MESSAGE)
    await this.deps.profiles.update((profile) => ({ ...profile, activeGroup: { owner: repo.owner, name: repo.name } }))
  }

  /** The network Radmin last failed to leave. */
  private refusedLeave?: string

  async leaveGroup(): Promise<void> {
    this.assertNoActiveSession()
    const profile = await this.deps.profiles.load()
    const active = findActiveGroup(profile)
    if (active) await this.assertNoUnsentWorld(active)
    if (active && !(await this.isNetworkShared(active))) {
      const isOwner = profile.account ? isOwnedBy(active, profile.account.login) : false
      // Radmin may not be drivable, or the network already gone: asking again removes the group anyway.
      if (!(await this.deps.radmin.leave(active, isOwner)) && this.refusedLeave !== active.radminNetwork) {
        this.refusedLeave = active.radminNetwork
        throw new Error(MANUAL_LEAVE_MESSAGE)
      }
    }
    await this.deps.profiles.update((profile) => {
      const active = findActiveGroup(profile)
      const groups = active ? profile.groups.filter((group) => !isSameRepo(group, active)) : profile.groups
      return { ...profile, groups, activeGroup: groups[0] && { owner: groups[0].owner, name: groups[0].name } }
    })
  }

  async renameGroup(name: string): Promise<void> {
    this.assertNoActiveSession()
    const trimmed = name.trim()
    if (trimmed === '') throw new Error(NAME_REQUIRED_MESSAGE)
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    await this.applyRename(group, await renameRepo(group, trimmed, credentials))
  }

  async removeMember(login: string): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const { operators = [] } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    if (operators.includes(login.toLowerCase())) await this.setOperator(login, false)
    await removeMember(group, credentials, login)
  }

  async replaceWorld(folder: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireManagedGroup()
    await this.assertNoUnsentWorld(group)
    await replaceWorld(group, folder, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  async deleteWorld(): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireManagedGroup()
    await this.assertNoUnsentWorld(group)
    await deleteWorld(group, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  /** Online means the member's app announces the group on the Radmin network now; this app counts for itself. */
  async listMembers(repo?: WorldRepo): Promise<GroupMember[]> {
    const { credentials, group, profile, isActive } = await this.requireGroup(repo)
    const playerNames = this.deps.beacon.onlinePlayerNames(group)
    if (isActive) playerNames.set(profile.account.login.toLowerCase(), profile.playerName)
    const client = GitHubClient.forRepo(group, credentials)
    const [settings, members] = await Promise.all([
      readGroupSettings(client).catch((error: unknown) => void console.warn('Operadores não lidos', error)),
      listMembers(group, credentials)
    ])
    const operators = settings?.operators ?? []
    return Promise.all(
      members.map(async (member) => {
        const announced = playerNames.get(member.login.toLowerCase())
        const isSelf = member.login.toLowerCase() === profile.account.login.toLowerCase()
        const shared = isSelf
          ? { nick: profile.playerName, ...pictureOf(profile) }
          : await readPlayerProfile(client, member.login).catch((error: unknown) => void console.warn('Perfil de membro não lido', error))
        const isOperator = operators.includes(member.login.toLowerCase())
        return { ...member, isOperator, isOnline: announced !== undefined, playerName: announced ?? shared?.nick, photo: shared?.photo, isGitHubPhoto: shared?.isGitHubPhoto }
      })
    )
  }

  async addMember(login: string): Promise<void> {
    const trimmed = login.trim()
    if (trimmed === '') throw new Error(LOGIN_REQUIRED_FOR_INVITE_MESSAGE)
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    await addMember(group, credentials, trimmed)
  }

  async listInvites(): Promise<PendingInvite[]> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    return listInvites(group, credentials)
  }

  async reinvite(login: string): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    await reinvite(group, credentials, login)
  }

  async setOperator(login: string, isOperator: boolean): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const { operators = [] } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    const others = operators.filter((operator) => operator !== login.toLowerCase())
    const next = isOperator ? [...others, login.toLowerCase()] : others
    await updateGroupSettings(group, { operators: next }, credentials)
    await this.saveGroup({ ...group, operators: next })
  }

  /** Mods are built for one game version, so it only changes without them. */
  async setMinecraftVersion(minecraftVersion: string): Promise<void> {
    const { credentials, group } = await this.requireActiveGroup()
    const { mods } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    if (mods) throw new Error(MODS_PIN_VERSION_MESSAGE)
    return this.changeGroupSettings({ minecraftVersion })
  }

  publishMods(folder: string): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, onProgress }) => {
      const loader = await detectPackLoader(await findGameFolder(folder))
      const signature = await readModsSignature(folder)
      const mods = await publishMods({ repo: group, credentials, folder, loader, minecraftVersion, onProgress })
      return { mods, source: { kind: 'folder', folder, loader, signature } }
    })
  }

  private followPack(slug: string): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion }) => {
      const { pack, release } = await publishCurseForgePack({
        repo: group,
        credentials,
        slug,
        minecraftVersion,
        digestCachePath: this.deps.modDigestCachePath,
        signal: new AbortController().signal
      })
      return { mods: pack, source: { kind: 'curseforge', slug, fileId: release.fileId } }
    })
  }

  private publishPack(build: (request: PackRequest) => Promise<{ mods: ModPack; source?: ModsSource }>): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods: current, onProgress }) => {
      const { mods, source } = await build({ group, credentials, minecraftVersion, onProgress })
      const added = current ? addedFiles(current) : []
      const composed = await composePack({ repo: group, credentials, minecraftVersion, installedModsDir }, mods, added)
      await this.changeGroupSettings({ mods: composed })
      await this.saveGroup({ ...group, modsSource: source })
    })
  }

  /** One change to the mod list at a time: each one starts from what the last left. */
  private async changeMods(change: (request: ModsChange) => Promise<void>): Promise<void> {
    this.assertNoActiveSession()
    if (this.isPublishingMods) throw new Error(MODS_BUSY_MESSAGE)
    this.isPublishingMods = true
    const onProgress = (progress: TransferProgress) => this.deps.publishModsProgress(progress)
    try {
      await this.modsQueue.run(async () => {
        const { credentials, group } = await this.requireManagedGroup()
        const { minecraftVersion, mods } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
        const installedModsDir = this.deps.installedModsDirOf(group)
        await change({ group, credentials, minecraftVersion, mods, installedModsDir, onProgress })
      })
    } catch (error) {
      console.warn('Mods não enviados', error)
      throw error
    } finally {
      this.isPublishingMods = false
      this.deps.publishModsProgress(undefined)
    }
  }

  async addMods(paths: string[]): Promise<void> {
    const { group, credentials } = await this.requireManagedGroup()
    if (await this.isServerOpen(group, credentials)) return queueMods(this.deps.pendingModsPathOf(group), paths)
    await this.sendMods(paths)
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
        await this.sendMods([path])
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

  private async isServerOpen(group: Group, credentials: GitHubCredentials): Promise<boolean> {
    return this.deps.isSessionActive() || isHostActive(GitHubClient.forRepo(group, credentials))
  }

  /** A zip is a whole pack and goes first, so the jars picked with it land on top. */
  private async sendMods(paths: string[]): Promise<void> {
    const archives = paths.filter((path) => path.toLowerCase().endsWith('.zip'))
    const jars = paths.filter((path) => !archives.includes(path))
    for (const archive of archives) await this.addPackArchive(archive)
    if (jars.length === 0) return
    await this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods }) => {
      const pack = mods ?? (await emptyPack(jars[0], minecraftVersion))
      const next = await addJarsToPack({ repo: group, credentials, minecraftVersion, installedModsDir }, pack, jars)
      await this.changeGroupSettings({ mods: next })
    })
  }

  private addPackArchive(path: string): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion }) => {
      const request = { repo: group, credentials, minecraftVersion, digestCachePath: this.deps.modDigestCachePath, signal: new AbortController().signal }
      return { mods: await publishPackArchive(path, request) }
    })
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
      const { mods } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
      if (!mods) throw new Error(NO_PACK_MESSAGE)
      const files = mods.files.map((file) => (file.sha1 === sha1 ? { ...file, isGameOnly } : file))
      await updateGroupSettings(group, { mods: { ...mods, files } }, credentials)
    })
  }

  private changeAddedMods(compose: (target: ModGroup, pack: ModPack) => Promise<ModPack | undefined>): Promise<void> {
    return this.changeMods(async ({ group, credentials, minecraftVersion, installedModsDir, mods }) => {
      if (!mods) throw new Error(NO_PACK_MESSAGE)
      await this.changeGroupSettings({ mods: await compose({ repo: group, credentials, minecraftVersion, installedModsDir }, mods) })
    })
  }

  async listPcMods(): Promise<PcMod[]> {
    const { credentials, group } = await this.requireManagedGroup()
    const { minecraftVersion, mods } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    return listPcMods(mods, minecraftVersion)
  }

  /** The mods added one by one stay; without any, the group goes back to vanilla. */
  async removePack(): Promise<void> {
    await this.changeMods(async ({ mods }) => {
      if (!mods) return
      const added = addedFiles(mods)
      const kept = { loader: mods.loader, loaderVersion: mods.loaderVersion, files: added }
      await this.changeGroupSettings({ mods: added.length === 0 ? undefined : kept })
    })
    const { group } = await this.requireActiveGroup()
    await this.saveGroup({ ...group, modsSource: undefined })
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
      return { update: { version }, apply: () => this.followPack(newer.slug) }
    }
    if (source.kind === 'folder' && !isComparableSignature(source.signature)) {
      await this.rememberPackFolder(group, source.folder, source.loader)
    } else if (source.kind === 'folder' && (await readModsSignature(source.folder)) !== source.signature) {
      return { update: { version: 'Pasta alterada' }, apply: () => this.publishMods(source.folder) }
    }
    return undefined
  }

  private async findAddedModsUpdate(group: Group): Promise<PendingUpdate | undefined> {
    const { credentials } = await this.requireSignedIn()
    const { mods, minecraftVersion } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    const updates = mods ? await findAddedUpdates(mods, minecraftVersion) : []
    if (updates.length === 0) return undefined
    const version = updates.length === 1 ? updates[0].file.name.replace(/\.jar$/i, '') : `${updates.length} mods`
    return { update: { version }, apply: () => this.changeAddedMods((target, pack) => applyAddedUpdates(target, pack, updates)) }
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
      listGitHubBackups(GitHubClient.forRepo(group, credentials), signal)
    ])
    return [...local, ...remote].sort((first, second) => (second.createdAt ?? '').localeCompare(first.createdAt ?? ''))
  }

  async deleteLocalBackup(name: string): Promise<void> {
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!group) throw new Error(NO_GROUP_MESSAGE)
    await deleteLocalBackup(await this.deps.backupsDirsOf(group), name)
  }

  async getGroupInfo(repo?: WorldRepo): Promise<GroupInfo> {
    const { credentials, group } = await this.requireGroup(repo)
    const client = GitHubClient.forRepo(group, credentials)
    const settings = await requireGroupSettings(client)
    return {
      minecraftVersion: settings.minecraftVersion,
      isOnlineMode: settings.isOnlineMode ?? true,
      serverOptions: { ...DEFAULT_SERVER_OPTIONS, ...settings.serverOptions },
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

  async logout(): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    await this.deps.logout()
  }

  private async changeGroupSettings(change: Partial<GroupSettings>): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireManagedGroup()
    await updateGroupSettings(group, change, credentials)
  }

  private async startJoin(repo: WorldRepo, inviteGroup?: Group): Promise<void> {
    const { credentials, profile } = await this.requireSignedIn()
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

  private async requireSignedIn(): Promise<SignedIn> {
    const credentials = await this.deps.loadCredentials()
    const profile = await this.deps.profiles.load()
    if (!credentials || !profile.account) throw new Error(LOGIN_REQUIRED_MESSAGE)
    return { credentials, profile: { ...profile, account: profile.account }, group: findActiveGroup(profile) }
  }

  private async requireActiveGroup(): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireSignedIn()
    if (!signedIn.group) throw new Error(NO_GROUP_MESSAGE)
    return { ...signedIn, group: signedIn.group }
  }

  /** A saved group by repo, or the active one when no repo is given. */
  private async requireGroup(repo?: WorldRepo): Promise<SignedIn & { group: Group; isActive: boolean }> {
    const signedIn = await this.requireSignedIn()
    const group = repo ? signedIn.profile.groups.find((saved) => isSameRepo(saved, repo)) : signedIn.group
    if (!group) throw new Error(repo ? UNKNOWN_GROUP_MESSAGE : NO_GROUP_MESSAGE)
    return { ...signedIn, group, isActive: signedIn.group !== undefined && isSameRepo(signedIn.group, group) }
  }

  private async requireOwnedGroup(notOwnerMessage: string): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireActiveGroup()
    if (!isOwnedBy(signedIn.group, signedIn.profile.account.login)) throw new Error(notOwnerMessage)
    return signedIn
  }

  /** Operators are read from GitHub each time, so a role taken back stops working at once. */
  private async requireManagedGroup(): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireActiveGroup()
    const { credentials, profile, group } = signedIn
    if (isOwnedBy(group, profile.account.login)) return signedIn
    const { operators } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    if (!canManage({ ...group, operators }, profile.account.login)) throw new Error(MANAGERS_ONLY_MESSAGE)
    return signedIn
  }

  private assertNoActiveSession(): void {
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
    await this.deps.moveLocalGroup(group, renamed)
    const repo = { owner: renamed.owner, name: renamed.name }
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => (isSameRepo(known, group) ? { ...known, ...repo } : known)),
      activeGroup: profile.activeGroup && isSameRepo(profile.activeGroup, group) ? repo : profile.activeGroup
    }))
  }

  /** A network another group here also uses is not this group's to delete or leave. */
  private async isNetworkShared(group: Group): Promise<boolean> {
    const { groups } = await this.deps.profiles.load()
    return groups.some((other) => !isSameRepo(other, group) && other.radminNetwork === group.radminNetwork)
  }

  private async saveGroup(group: Group): Promise<void> {
    await this.deps.profiles.update((profile) => {
      const isKnown = profile.groups.some((known) => isSameRepo(known, group))
      const merge = (known: Group): Group => (isSameRepo(known, group) ? { ...known, ...group } : known)
      const groups = isKnown ? profile.groups.map(merge) : [...profile.groups, group]
      return { ...profile, groups, activeGroup: { owner: group.owner, name: group.name } }
    })
  }
}
