import type { CreateGroupRequest, Group, JoinState, LocalProfile, WorldRepo } from '../../shared/contract'
import type { ProfileStore } from '../account/profile-store'
import type { GroupBeacon } from '../lan/group-beacon'
import { addMember } from './collaborators'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { createGroup, listWorldRepos, updateGroupRadmin } from './create-group'
import { readGroupSettings } from './repo-layout'
import { decodeInvite, encodeInvite } from './invite-code'
import { JoinFlow } from './join-flow'

const LOGIN_REQUIRED_MESSAGE = 'Entre com o GitHub primeiro'
const NO_GROUP_MESSAGE = 'Sem grupo'
const SESSION_ACTIVE_MESSAGE = 'Pare o servidor antes'
const OWNER_ONLY_MESSAGE = 'Só o dono do grupo pode mudar a rede'

export interface GroupServiceDeps {
  profiles: ProfileStore
  beacon: Pick<GroupBeacon, 'announce' | 'answerJoinRequest' | 'sendJoinRequest' | 'stopJoinRequest' | 'isOwnerOnline'>
  loadCredentials(): Promise<GitHubCredentials | undefined>
  logout(): Promise<void>
  publishJoinState(state: JoinState): void
  isSessionActive(): boolean
}

interface SignedIn {
  credentials: GitHubCredentials
  profile: LocalProfile & Required<Pick<LocalProfile, 'account'>>
}

export class GroupService {
  private joinFlow?: JoinFlow

  constructor(private readonly deps: GroupServiceDeps) {}

  /** Keeps the LAN announcement and any pending join in step with the saved profile. */
  applyProfile(profile: LocalProfile, credentials: GitHubCredentials | undefined): void {
    const { group, account, playerName } = profile
    if (!account || !credentials) this.cancelJoin()
    if (!group || !account || !credentials) return this.deps.beacon.announce(undefined)
    const repo = { owner: group.owner, name: group.name }
    const isOwner = account.login.toLowerCase() === group.owner.toLowerCase()
    this.deps.beacon.announce({ repo, radminNetwork: group.radminNetwork, playerName, isOwner })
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
      const { credentials, profile } = await this.requireSignedIn()
      if (!profile.group) throw new Error(NO_GROUP_MESSAGE)
      await addMember(profile.group, credentials, login)
    }
    this.deps.beacon.answerJoinRequest(login, isAccepted)
  }

  async updateRadmin(radminNetwork: string, radminPassword: string): Promise<void> {
    this.assertNoActiveSession()
    const { credentials, profile } = await this.requireSignedIn()
    const { group } = profile
    if (!group) throw new Error(NO_GROUP_MESSAGE)
    if (profile.account.login.toLowerCase() !== group.owner.toLowerCase()) throw new Error(OWNER_ONLY_MESSAGE)
    await updateGroupRadmin(group, { radminNetwork, radminPassword }, credentials)
    await this.saveGroup({ ...group, radminNetwork, radminPassword })
  }

  /** Members learn about a network the owner changed the next time the app opens. */
  async refreshGroupSettings(): Promise<void> {
    const credentials = await this.deps.loadCredentials()
    const { group } = await this.deps.profiles.load()
    if (!credentials || !group) return
    const settings = await readGroupSettings(GitHubClient.forRepo(group, credentials))
    if (!settings) return
    const { radminNetwork, radminPassword } = settings
    if (radminNetwork === group.radminNetwork && radminPassword === group.radminPassword) return
    await this.saveGroup({ ...group, radminNetwork, radminPassword })
  }

  async leaveGroup(): Promise<void> {
    this.assertNoActiveSession()
    await this.saveGroup(undefined)
  }

  async logout(): Promise<void> {
    this.assertNoActiveSession()
    this.cancelJoin()
    await this.deps.logout()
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
      publishJoinState: (state) => this.deps.publishJoinState(state),
      onJoined: (group) => this.saveGroup(group)
    })
    this.joinFlow.start(repo, inviteGroup)
  }

  private async requireSignedIn(): Promise<SignedIn> {
    const credentials = await this.deps.loadCredentials()
    const profile = await this.deps.profiles.load()
    if (!credentials || !profile.account) throw new Error(LOGIN_REQUIRED_MESSAGE)
    return { credentials, profile: { ...profile, account: profile.account } }
  }

  private assertNoActiveSession(): void {
    if (this.deps.isSessionActive()) throw new Error(SESSION_ACTIVE_MESSAGE)
  }

  private async saveGroup(group: Group | undefined): Promise<void> {
    await this.deps.profiles.update((profile) => ({ ...profile, group }))
  }
}
