import { randomUUID } from 'node:crypto'
import { createSocket, type RemoteInfo, type Socket } from 'node:dgram'
import type { GroupActivity, JoinRequest, NearbyGroup, WorldRepo } from '../../shared/contract'
import type { HostedActivity } from '../../shared/session-phases'
import { isSameRepo } from '../../shared/world-repo'
import { encodeBeaconMessage, parseBeaconMessage, type BeaconPayload, type JoinAnswerPayload, type JoinRequestPayload } from './beacon-message'
import { ExpiringEntries } from './expiring-entries'
import { summarizeGroupActivity, summarizeNearbyGroups, type AnnouncedGroup } from './nearby-groups'

export type { AnnouncedGroup } from './nearby-groups'

export const GROUP_BEACON_PORT = 47625
// Radmin VPN hands out 26.0.0.0/8 addresses, so this reaches every peer on the Radmin networks.
const RADMIN_BROADCAST_ADDRESS = '26.255.255.255'
const REPEAT_INTERVAL_MS = 5_000
const ENTRY_LIFETIME_MS = 15_000

export interface GroupBeaconDeps {
  onNearbyGroups(groups: NearbyGroup[]): void
  onJoinRequests(requests: JoinRequest[]): void
  onJoinDeclined(repo: WorldRepo): void
  /** Changes when a member's app shows up, leaves or takes another name. */
  onPresenceChanged?(presence: string): void
  onGroupActivity?(groups: GroupActivity[]): void
}

interface PendingJoinRequest {
  repo: WorldRepo
  request: JoinRequest
}

const messageRepo = (message: { owner: string; repo: string }): WorldRepo => ({ owner: message.owner, name: message.repo })

export class GroupBeacon {
  private readonly senderId = randomUUID()
  private readonly announcements = new ExpiringEntries<AnnouncedGroup>(ENTRY_LIFETIME_MS)
  private readonly joinRequests = new ExpiringEntries<JoinRequest>(ENTRY_LIFETIME_MS)
  // Requesters repeat until they see the answer, so answered logins stay muted while they keep asking.
  private readonly answeredLogins = new ExpiringEntries<boolean>(ENTRY_LIFETIME_MS)
  private socket?: Socket
  private isBound = false
  private repeatTimer?: NodeJS.Timeout
  private announced?: AnnouncedGroup
  private readLoginsInGame: () => string[] = () => []
  private hostedActivity?: { repo: WorldRepo; activity?: HostedActivity }
  private pendingRequest?: PendingJoinRequest
  private lastNearbyGroups = ''
  private lastJoinRequests = ''
  private lastPresence = ''
  private lastGroupActivity = ''

  constructor(private readonly deps: GroupBeaconDeps) {}

  start(): void {
    if (this.repeatTimer) return
    this.openSocket()
    this.repeatTimer = setInterval(() => this.tick(), REPEAT_INTERVAL_MS)
  }

  announce(group: AnnouncedGroup | undefined): void {
    this.announced = group
    this.joinRequests.clear()
    this.answeredLogins.clear()
    this.publishChanges()
    this.repeatActive()
  }

  /** False while the port is not bound, e.g. before the Radmin adapter is up: nothing is heard or sent. */
  get isListening(): boolean {
    return this.isBound
  }

  /** Nickname by lowercase login, for members whose app announces this group on the Radmin network right now. */
  onlinePlayerNames(repo: WorldRepo): Map<string, string> {
    const announcers = this.announcements.values().filter((group) => isSameRepo(group.repo, repo))
    return new Map(announcers.flatMap((group) => (group.login ? [[group.login.toLowerCase(), group.playerName] as const] : [])))
  }

  /** Login of the member whose app announces from this Radmin address. */
  loginAtAddress(repo: WorldRepo, address: string): string | undefined {
    return this.announcements.values().find((group) => isSameRepo(group.repo, repo) && group.address === address)?.login
  }

  loginsInGame(repo: WorldRepo): string[] {
    const hosts = this.announcements.values().filter((group) => isSameRepo(group.repo, repo))
    return hosts.flatMap((group) => group.loginsInGame ?? [])
  }

  /** Asked at every announcement, so the list follows the game without being pushed on each change. */
  shareLoginsInGame(read: () => string[]): void {
    this.readLoginsInGame = read
  }

  shareActivity(repo: WorldRepo, activity: HostedActivity | undefined): void {
    const previous = this.hostedActivity
    if (previous && isSameRepo(previous.repo, repo) && previous.activity === activity) return
    this.hostedActivity = { repo, activity }
    if (this.announced && isSameRepo(this.announced.repo, repo)) this.repeatActive()
  }

  isOwnerOnline(repo: WorldRepo): boolean {
    return summarizeNearbyGroups(this.announcements.values()).some((group) => group.isOwnerOnline && isSameRepo(group.repo, repo))
  }

  sendJoinRequest(repo: WorldRepo, request: JoinRequest): void {
    this.pendingRequest = { repo, request }
    this.repeatActive()
  }

  stopJoinRequest(): void {
    this.pendingRequest = undefined
  }

  answerJoinRequest(login: string, isAccepted: boolean): void {
    if (!this.announced?.isOwner) return
    this.joinRequests.delete(login)
    this.answeredLogins.set(login, isAccepted)
    this.sendAnswer(this.announced.repo, login, isAccepted)
    this.publishChanges()
  }

  close(): void {
    clearInterval(this.repeatTimer)
    this.repeatTimer = undefined
    this.closeSocket()
  }

  /** A failed bind (port taken, Radmin adapter not up yet) is retried on the next tick. */
  private openSocket(): void {
    const socket = createSocket({ type: 'udp4', reuseAddr: true })
    socket.on('error', (error) => {
      console.warn('Servidores por perto indisponíveis', error)
      if (this.socket === socket) this.closeSocket()
    })
    socket.on('message', (packet, sender) => this.receive(packet, sender))
    socket.bind(GROUP_BEACON_PORT, () => {
      socket.setBroadcast(true)
      this.isBound = true
      this.repeatActive()
    })
    this.socket = socket
  }

  private closeSocket(): void {
    this.socket?.close()
    this.socket = undefined
    this.isBound = false
  }

  private tick(): void {
    if (!this.socket) this.openSocket()
    this.repeatActive()
    this.publishChanges()
  }

  private repeatActive(): void {
    const group = this.announced
    if (group) {
      const { repo, radminNetwork, playerName, isOwner, login } = group
      const loginsInGame = this.readLoginsInGame()
      const activity = this.hostedActivity && isSameRepo(this.hostedActivity.repo, repo) ? this.hostedActivity.activity : undefined
      this.send({ kind: 'announce', owner: repo.owner, repo: repo.name, radminNetwork, playerName, isOwner, login, driveFolderId: repo.driveFolderId, loginsInGame, activity })
    }
    if (this.pendingRequest) {
      const { repo, request } = this.pendingRequest
      this.send({ kind: 'join-request', owner: repo.owner, repo: repo.name, ...request })
    }
  }

  private sendAnswer(repo: WorldRepo, login: string, isAccepted: boolean): void {
    this.send({ kind: 'join-answer', owner: repo.owner, repo: repo.name, login, isAccepted })
  }

  private send(payload: BeaconPayload): void {
    if (!this.socket || !this.isBound) return
    this.socket.send(encodeBeaconMessage(payload, this.senderId), GROUP_BEACON_PORT, RADMIN_BROADCAST_ADDRESS, (error) => {
      if (error) console.warn('Aviso na rede do Radmin não enviado', error)
    })
  }

  private receive(packet: Buffer, sender: RemoteInfo): void {
    const message = parseBeaconMessage(packet)
    if (!message || message.senderId === this.senderId) return
    if (message.kind === 'announce') {
      const { radminNetwork, playerName, isOwner, login, driveFolderId, loginsInGame, activity } = message
      const isNewSender = !this.announcements.get(message.senderId)
      this.announcements.set(message.senderId, {
        repo: { ...messageRepo(message), driveFolderId },
        radminNetwork,
        playerName,
        isOwner,
        login,
        loginsInGame,
        activity,
        address: sender.address
      })
      // Answered at once, so an app just opened does not wait for the next round to see who is here.
      if (isNewSender) this.repeatActive()
    }
    if (message.kind === 'join-request') this.receiveJoinRequest(message)
    if (message.kind === 'join-answer') this.receiveJoinAnswer(message)
    this.publishChanges()
  }

  private receiveJoinRequest(message: JoinRequestPayload): void {
    const group = this.announced
    if (!group?.isOwner || !isSameRepo(group.repo, messageRepo(message))) return
    const answer = this.answeredLogins.get(message.login)
    if (answer === undefined) {
      this.joinRequests.set(message.login, { login: message.login, playerName: message.playerName })
      return
    }
    this.answeredLogins.set(message.login, answer)
    this.sendAnswer(group.repo, message.login, answer)
  }

  private receiveJoinAnswer(message: JoinAnswerPayload): void {
    const pending = this.pendingRequest
    if (!pending || message.isAccepted) return
    if (message.login !== pending.request.login || !isSameRepo(pending.repo, messageRepo(message))) return
    this.pendingRequest = undefined
    this.deps.onJoinDeclined(pending.repo)
  }

  private publishChanges(): void {
    const announcements = this.announcements.values()
    const members = announcements.map(({ repo, login, playerName }) => [repo.owner, repo.name, login, playerName].join('/'))
    const presence = members.sort().join()
    if (presence !== this.lastPresence) {
      this.lastPresence = presence
      this.deps.onPresenceChanged?.(presence)
    }
    const groupActivity = summarizeGroupActivity(announcements)
    const groupActivityKey = JSON.stringify(groupActivity)
    if (groupActivityKey !== this.lastGroupActivity) {
      this.lastGroupActivity = groupActivityKey
      this.deps.onGroupActivity?.(groupActivity)
    }
    const nearbyGroups = summarizeNearbyGroups(announcements)
    const nearbyKey = JSON.stringify(nearbyGroups)
    if (nearbyKey !== this.lastNearbyGroups) {
      this.lastNearbyGroups = nearbyKey
      this.deps.onNearbyGroups(nearbyGroups)
    }
    const requests = this.joinRequests.values()
    const requestsKey = JSON.stringify(requests)
    if (requestsKey !== this.lastJoinRequests) {
      this.lastJoinRequests = requestsKey
      this.deps.onJoinRequests(requests)
    }
  }
}
