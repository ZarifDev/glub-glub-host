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
  PendingInvite,
  WorldRepo
} from '../../shared/contract'
import { findActiveGroup, isOwnedBy, isSameRepo } from '../../shared/world-repo'
import type { ProfileStore } from '../account/profile-store'
import type { GroupBeacon } from '../lan/group-beacon'
import { generateGroupNetwork, isSameNetwork } from '../network/group-network'
import type { VirtualNetwork } from '../network/virtual-network'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { fetchRepoSummary } from '../github/repo-summary'
import { forceReleaseLock } from '../session/host-lease'
import { SESSION_ACTIVE_MESSAGE } from '../session/session-controller'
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
const WORLD_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode trocar o mundo'
const UNKNOWN_GROUP_MESSAGE = 'Grupo não encontrado'
const MANAGE_OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode fazer isso'
const NAME_REQUIRED_MESSAGE = 'Digite um nome'
const OWNER_STAYS_MESSAGE = 'O dono não sai do grupo'
const UNSENT_WORLD_MESSAGE = 'Envie o mundo pendente antes'
const LOGIN_REQUIRED_FOR_INVITE_MESSAGE = 'Digite o login do GitHub'
const ORGANIZATION_ONLY_MESSAGE = 'O GitHub só muda permissão em grupos de organização'

const hasNetworkChanged = (group: Group, settings: GroupSettings): boolean =>
  settings.radminNetwork !== group.radminNetwork ||
  settings.radminPassword !== group.radminPassword ||
  !isSameNetwork(settings.network, group.network)

export interface GroupServiceDeps {
  profiles: ProfileStore
  beacon: Pick<
    GroupBeacon,
    'announce' | 'answerJoinRequest' | 'sendJoinRequest' | 'stopJoinRequest' | 'onlineLogins'
  >
  network: Pick<VirtualNetwork, 'onlineLogins'>
  loadCredentials(): Promise<GitHubCredentials | undefined>
  logout(): Promise<void>
  publishJoinState(state: JoinState): void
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
    return encodeInvite(group)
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

  async updateRadmin(radminNetwork: string, radminPassword: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile, group } = await this.requireOwnedGroup(OWNER_ONLY_MESSAGE)
    await updateGroupSettings(group, { radminNetwork, radminPassword }, credentials)
    await this.saveGroup({ ...group, radminNetwork, radminPassword })
  }

  /** Members learn about a network or name the owner changed the next time the app opens. */
  async refreshGroupSettings(): Promise<void> {
    const credentials = await this.deps.loadCredentials()
    const profile = await this.deps.profiles.load()
    const group = findActiveGroup(profile)
    if (!credentials || !group || !profile.account) return
    // GitHub redirects requests for a renamed repository, so the old name still reaches it.
    const client = GitHubClient.forRepo(group, credentials)
    const settings = await this.ensureGroupNetwork(group, profile.account.login, await readGroupSettings(client), credentials)
    if (settings && hasNetworkChanged(group, settings)) {
      const { radminNetwork, radminPassword, network } = settings
      await this.saveGroup({ ...group, radminNetwork, radminPassword, network })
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
    const active = findActiveGroup(await this.deps.profiles.load())
    if (active) await this.assertNoUnsentWorld(active)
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

  /** Online means the member's app is in the group's network now, or announces it over Radmin; this app counts for itself. */
  async listMembers(): Promise<GroupMember[]> {
    const { credentials, group, profile } = await this.requireActiveGroup()
    const online = new Set([...this.deps.beacon.onlineLogins(group), ...this.deps.network.onlineLogins()])
    online.add(profile.account.login.toLowerCase())
    return (await listMembers(group, credentials)).map((member) => ({ ...member, isOnline: online.has(member.login.toLowerCase()) }))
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

  setMinecraftVersion(minecraftVersion: string): Promise<void> {
    return this.changeGroupSettings({ minecraftVersion })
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

  async getGroupInfo(): Promise<GroupInfo> {
    const { credentials, group } = await this.requireActiveGroup()
    const client = GitHubClient.forRepo(group, credentials)
    const [settings, summary] = await Promise.all([requireGroupSettings(client), fetchRepoSummary(client)])
    return {
      minecraftVersion: settings.minecraftVersion,
      isOnlineMode: settings.isOnlineMode ?? true,
      owner: group.owner,
      canChangePermissions: summary?.isOrganization === true
    }
  }

  async logout(): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    await this.deps.logout()
  }

  /** Groups from before EasyTier get their network from the owner's app; a host in session only delays it to the next open. */
  private async ensureGroupNetwork(
    group: Group,
    login: string,
    settings: GroupSettings | undefined,
    credentials: GitHubCredentials
  ): Promise<GroupSettings | undefined> {
    if (!settings || settings.network || !isOwnedBy(group, login)) return settings
    const network = generateGroupNetwork()
    try {
      await updateGroupSettings(group, { network }, credentials)
      return { ...settings, network }
    } catch (error) {
      console.warn('Rede do grupo não criada, nova tentativa ao abrir', error)
      return settings
    }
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

  private async saveGroup(group: Group): Promise<void> {
    await this.deps.profiles.update((profile) => {
      const isKnown = profile.groups.some((known) => isSameRepo(known, group))
      const merge = (known: Group): Group => (isSameRepo(known, group) ? { ...known, ...group } : known)
      const groups = isKnown ? profile.groups.map(merge) : [...profile.groups, group]
      return { ...profile, groups, activeGroup: { owner: group.owner, name: group.name } }
    })
  }
}
