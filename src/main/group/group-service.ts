import type {
  BackupEntry,
  CreateGroupRequest,
  Group,
  GroupInfo,
  GroupMember,
  GroupSettings,
  JoinState,
  LocalProfile,
  MemberPermission,
  ModLoader,
  ModPack,
  ModsSource,
  PendingInvite,
  TransferProgress,
  WorldRepo
} from '../../shared/contract'
import { findActiveGroup, isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { findLatestRelease, parsePackSlug } from '../mods/curseforge-pack'
import { readModsSignature } from '../mods/mods-signature'
import { publishCurseForgePack } from '../mods/publish-curseforge'
import { publishMods } from '../mods/publish-mods'
import type { ProfileStore } from '../account/profile-store'
import type { GroupBeacon } from '../lan/group-beacon'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { fetchRepoSummary } from '../github/repo-summary'
import { forceReleaseLock } from '../session/host-lease'
import { SESSION_ACTIVE_MESSAGE } from '../session/session-controller'
import type { RadminNetworks } from '../setup/radmin-network'
import { backUpWorldBranch } from './backup-branches'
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
const MANUAL_LEAVE_MESSAGE = 'Saia da rede pelo Radmin antes'
const MANUAL_PASSWORD_MESSAGE = 'Não mudei a senha no Radmin'
const WORLD_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode trocar o mundo'
const UNKNOWN_GROUP_MESSAGE = 'Grupo não encontrado'
const MANAGE_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode fazer isso'
const NAME_REQUIRED_MESSAGE = 'Digite um nome'
const OWNER_STAYS_MESSAGE = 'O dono não sai do grupo'
const UNSENT_WORLD_MESSAGE = 'Envie o mundo pendente antes'
const LOGIN_REQUIRED_FOR_INVITE_MESSAGE = 'Digite o login do GitHub'
const MODS_PIN_VERSION_MESSAGE = 'Remova os mods antes'
const ORGANIZATION_ONLY_MESSAGE = 'O GitHub só muda permissão em grupos de organização'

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
  /** Undefined once the upload is over. */
  publishModsProgress(progress: TransferProgress | undefined): void
  isSessionActive(): boolean
  resetSyncState(repo: WorldRepo): Promise<void>
  hasUnsentWorld(repo: WorldRepo): Promise<boolean>
  backupsDirOf(repo: WorldRepo): string
  /** Closes the session on the group first, since it reads and writes that folder. */
  moveLocalGroup(from: WorldRepo, to: WorldRepo): Promise<void>
}

interface SignedIn {
  credentials: GitHubCredentials
  profile: LocalProfile & Required<Pick<LocalProfile, 'account'>>
  group?: Group
}

export class GroupService {
  private joinFlow?: JoinFlow
  private isRepublishingMods = false
  /** A source that failed is not tried again until it changes, so a broken pack is not downloaded every few minutes. */
  private failedModsVersion?: string

  constructor(private readonly deps: GroupServiceDeps) {}

  /** Keeps the LAN announcement and any pending join in step with the saved profile. */
  applyProfile(profile: LocalProfile, credentials: GitHubCredentials | undefined): void {
    const group = findActiveGroup(profile)
    const { account, playerName } = profile
    if (!account || !credentials) this.cancelJoin()
    if (!group || !account || !credentials) return this.deps.beacon.announce(undefined)
    const repo = { owner: group.owner, name: group.name }
    const isOwner = isOwnedBy(group, account.login)
    this.deps.beacon.announce({ repo, radminNetwork: group.radminNetwork, playerName, isOwner, login: account.login })
  }

  async listWorldRepos(): Promise<WorldRepo[]> {
    return listWorldRepos((await this.requireSignedIn()).credentials)
  }

  async createGroup(request: CreateGroupRequest): Promise<string> {
    const { credentials, profile } = await this.requireSignedIn()
    const group = await createGroup(request, profile.account.login, credentials)
    await this.saveGroup(group)
    // Created now, so the invite code works as soon as it is shared; Jogar tries again if this fails.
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
    const { credentials, profile, group } = await this.requireOwnedGroup(OWNER_ONLY_MESSAGE)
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
    if (settings && (settings.radminNetwork !== group.radminNetwork || settings.radminPassword !== group.radminPassword)) {
      await this.saveGroup({ ...group, radminNetwork: settings.radminNetwork, radminPassword: settings.radminPassword })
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

  async leaveGroup(): Promise<void> {
    this.assertNoActiveSession()
    const profile = await this.deps.profiles.load()
    const active = findActiveGroup(profile)
    if (active) await this.assertNoUnsentWorld(active)
    if (active && !(await this.isNetworkShared(active))) {
      const isOwner = profile.account ? isOwnedBy(active, profile.account.login) : false
      if (!(await this.deps.radmin.leave(active, isOwner))) throw new Error(MANUAL_LEAVE_MESSAGE)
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
    await removeMember(group, credentials, login)
  }

  async replaceWorld(folder: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireOwnedGroup(WORLD_OWNER_ONLY_MESSAGE)
    await this.assertNoUnsentWorld(group)
    await replaceWorld(group, folder, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  async deleteWorld(): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireOwnedGroup(WORLD_OWNER_ONLY_MESSAGE)
    await this.assertNoUnsentWorld(group)
    await deleteWorld(group, credentials, profile.settings.backupLimit)
    await this.deps.resetSyncState(group)
  }

  /** Online means the member's app announces the group on the Radmin network now; this app counts for itself. */
  async listMembers(repo?: WorldRepo): Promise<GroupMember[]> {
    const { credentials, group, profile, isActive } = await this.requireGroup(repo)
    const playerNames = this.deps.beacon.onlinePlayerNames(group)
    if (isActive) playerNames.set(profile.account.login.toLowerCase(), profile.playerName)
    return (await listMembers(group, credentials)).map((member) => {
      const playerName = playerNames.get(member.login.toLowerCase())
      return { ...member, isOnline: playerName !== undefined, playerName }
    })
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

  async setMemberPermission(login: string, permission: MemberPermission): Promise<void> {
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    if (isOwnedBy(group, login)) throw new Error(OWNER_STAYS_MESSAGE)
    const summary = await fetchRepoSummary(GitHubClient.forRepo(group, credentials))
    if (!summary?.isOrganization) throw new Error(ORGANIZATION_ONLY_MESSAGE)
    await addMember(group, credentials, login, permission)
  }

  /** Mods are built for one game version, so it only changes without them. */
  async setMinecraftVersion(minecraftVersion: string): Promise<void> {
    const { credentials, group } = await this.requireActiveGroup()
    const { mods } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    if (mods) throw new Error(MODS_PIN_VERSION_MESSAGE)
    return this.changeGroupSettings({ minecraftVersion })
  }

  publishMods(folder: string, loader: ModLoader): Promise<void> {
    return this.publishPack(async ({ group, credentials, minecraftVersion, onProgress }) => {
      const signature = await readModsSignature(folder)
      const mods = await publishMods({ repo: group, credentials, folder, loader, minecraftVersion, onProgress })
      return { mods, source: { kind: 'folder', folder, loader, signature } }
    })
  }

  /** The pack's page on CurseForge is the source, like a launcher following a modpack. */
  async followModpack(link: string): Promise<void> {
    const slug = parsePackSlug(link)
    await this.publishPack(async ({ group, credentials, minecraftVersion }) => {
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

  private async publishPack(build: (request: PackRequest) => Promise<{ mods: ModPack; source: ModsSource }>): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    const { minecraftVersion } = await requireGroupSettings(GitHubClient.forRepo(group, credentials))
    const onProgress = (progress: TransferProgress) => this.deps.publishModsProgress(progress)
    onProgress({ doneBytes: 0, totalBytes: 0 })
    try {
      const { mods, source } = await build({ group, credentials, minecraftVersion, onProgress })
      await this.changeGroupSettings({ mods })
      await this.saveGroup({ ...group, modsSource: source })
    } catch (error) {
      console.warn('Mods não enviados', error)
      throw error
    } finally {
      this.deps.publishModsProgress(undefined)
    }
  }

  async removeMods(): Promise<void> {
    await this.changeGroupSettings({ mods: undefined })
    const { group } = await this.requireActiveGroup()
    await this.saveGroup({ ...group, modsSource: undefined })
  }

  /** The pack or folder the mods came from is the source: when it changed since the last publish, the group gets the new list. */
  async republishModsIfChanged(): Promise<void> {
    if (this.deps.isSessionActive() || this.isRepublishingMods) return
    const { profile, group } = await this.requireSignedIn()
    const source = group?.modsSource
    if (!group || !source || !isOwnedBy(group, profile.account.login)) return
    this.isRepublishingMods = true
    try {
      await this.republishFrom(source)
    } finally {
      this.isRepublishingMods = false
    }
  }

  private async republishFrom(source: ModsSource): Promise<void> {
    const isPack = source.kind === 'curseforge'
    const version = isPack ? String((await findLatestRelease(source.slug)).fileId) : await readModsSignature(source.folder)
    if (version === (isPack ? String(source.fileId) : source.signature) || version === this.failedModsVersion) return
    try {
      await (isPack ? this.followModpack(source.slug) : this.publishMods(source.folder, source.loader))
    } catch (error) {
      this.failedModsVersion = version
      throw error
    }
  }

  setOnlineMode(isOnlineMode: boolean): Promise<void> {
    return this.changeGroupSettings({ isOnlineMode })
  }

  async listBackups(): Promise<BackupEntry[]> {
    const { credentials, group } = await this.requireActiveGroup()
    const signal = new AbortController().signal
    const [local, remote] = await Promise.all([
      listLocalBackups(this.deps.backupsDirOf(group)),
      listGitHubBackups(GitHubClient.forRepo(group, credentials), signal)
    ])
    return [...local, ...remote].sort((first, second) => (second.createdAt ?? '').localeCompare(first.createdAt ?? ''))
  }

  async deleteLocalBackup(name: string): Promise<void> {
    const group = findActiveGroup(await this.deps.profiles.load())
    if (!group) throw new Error(NO_GROUP_MESSAGE)
    await deleteLocalBackup(this.deps.backupsDirOf(group), name)
  }

  /** For a lock left by a PC that is not coming back; the world on GitHub goes to a backup branch first. */
  async forceReleaseLock(): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
    const client = GitHubClient.forRepo(group, credentials)
    await backUpWorldBranch(client, profile.settings.backupLimit, new AbortController().signal)
    await forceReleaseLock(client)
  }

  async getGroupInfo(repo?: WorldRepo): Promise<GroupInfo> {
    const { credentials, group } = await this.requireGroup(repo)
    const client = GitHubClient.forRepo(group, credentials)
    const [settings, summary] = await Promise.all([requireGroupSettings(client), fetchRepoSummary(client)])
    return {
      minecraftVersion: settings.minecraftVersion,
      isOnlineMode: settings.isOnlineMode ?? true,
      mods: settings.mods && { loader: settings.mods.loader, count: settings.mods.files.length },
      owner: group.owner,
      canChangePermissions: summary?.isOrganization === true
    }
  }

  async logout(): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    await this.deps.logout()
  }

  private async changeGroupSettings(change: Partial<GroupSettings>): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, group } = await this.requireOwnedGroup(MANAGE_OWNER_ONLY_MESSAGE)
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
