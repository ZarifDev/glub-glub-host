import type { CreateGroupRequest, GroupInvite, JoinState, LocalProfile } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'
import { createGroup, listWorldRepos } from './group/create-group'
import { decodeInvite, encodeInvite } from './group/invite-code'
import { addMember, JoinFlow } from './group/membership'
import { GroupBeacon } from './lan/group-beacon'
import type { LoginFlow } from './login-flow'
import { loadProfile, loadToken, saveProfile } from './profile-store'
import type { RendererEvents } from './renderer-events'
import type { SessionController } from './session-controller'

const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
const LOGIN_REQUIRED_MESSAGE = 'Entre com o GitHub primeiro'
const GROUP_ACTIVE_MESSAGE = 'Pare o servidor antes de sair'

async function requireToken(): Promise<string> {
  const token = await loadToken()
  if (!token) throw new Error(LOGIN_REQUIRED_MESSAGE)
  return token
}

export class GroupCoordinator {
  private readonly beacon: GroupBeacon
  private joinFlow?: JoinFlow

  constructor(
    private readonly events: RendererEvents,
    private readonly controller: SessionController,
    private readonly loginFlow: LoginFlow
  ) {
    this.beacon = new GroupBeacon({
      onNearbyGroups: (groups) => events.send(IpcChannel.nearbyGroups, groups),
      onJoinRequests: (requests) => events.send(IpcChannel.joinRequests, requests),
      onJoinDeclined: (invite) => this.joinFlow?.markDeclined(invite)
    })
  }

  async start(): Promise<void> {
    this.events.send(IpcChannel.joinState, IDLE_JOIN_STATE)
    this.beacon.start()
    await this.applyProfile()
  }

  async applyProfile(): Promise<void> {
    const profile = await loadProfile()
    const token = await loadToken()
    this.announce(profile, token)
    this.controller.attach(profile, token)
  }

  async listWorldRepos() {
    return listWorldRepos(await requireToken())
  }

  async createGroup(request: CreateGroupRequest): Promise<string> {
    const invite = await createGroup(request, await requireToken())
    await this.saveInvite(invite)
    return encodeInvite(invite)
  }

  async requestJoin(invite: GroupInvite): Promise<void> {
    const token = await requireToken()
    const { account, playerName } = await loadProfile()
    if (!account) throw new Error(LOGIN_REQUIRED_MESSAGE)
    this.joinFlow?.cancel()
    this.joinFlow = new JoinFlow({
      token,
      login: account.login,
      playerName,
      sendJoinRequest: (target) => this.beacon.sendJoinRequest(target, { login: account.login, playerName }),
      stopJoinRequest: () => this.beacon.stopJoinRequest(),
      publishJoinState: (state) => this.events.send(IpcChannel.joinState, state),
      onJoined: (joined) => this.saveInvite(joined)
    })
    this.joinFlow.start(invite)
  }

  requestJoinWithCode(inviteCode: string): Promise<void> {
    return this.requestJoin(decodeInvite(inviteCode))
  }

  cancelJoin(): void {
    this.joinFlow?.cancel()
    this.joinFlow = undefined
    this.events.send(IpcChannel.joinState, IDLE_JOIN_STATE)
  }

  async answerJoinRequest(login: string, isAccepted: boolean): Promise<void> {
    if (isAccepted) {
      const { invite } = await loadProfile()
      if (!invite) throw new Error('Sem grupo')
      await addMember(invite, await requireToken(), login)
    }
    this.beacon.answerJoinRequest(login, isAccepted)
  }

  async leaveGroup(): Promise<void> {
    this.assertNotHosting()
    await this.saveInvite(undefined)
  }

  async logout(): Promise<void> {
    this.assertNotHosting()
    this.cancelJoin()
    await this.loginFlow.logout()
    await this.applyProfile()
  }

  close(): void {
    this.beacon.close()
  }

  private assertNotHosting(): void {
    if (this.controller.isActive) throw new Error(GROUP_ACTIVE_MESSAGE)
  }

  private async saveInvite(invite: GroupInvite | undefined): Promise<void> {
    await saveProfile({ ...(await loadProfile()), invite })
    await this.applyProfile()
  }

  private announce(profile: LocalProfile, token: string | undefined): void {
    const { invite, account, playerName } = profile
    if (!invite || !account || !token) return this.beacon.announce(undefined)
    this.beacon.announce({ invite, playerName, isOwner: account.login === invite.owner })
  }
}
