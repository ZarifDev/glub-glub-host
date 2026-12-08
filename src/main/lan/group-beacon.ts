import { randomUUID } from 'node:crypto'
import { createSocket, type Socket } from 'node:dgram'
import type { GroupInvite, JoinRequest, NearbyGroup } from '../../shared/contract'
import { isSameRepo } from '../github/github-client'
import { encodeBeaconMessage, parseBeaconMessage, type BeaconPayload, type JoinAnswerPayload, type JoinRequestPayload } from './beacon-message'
import { ExpiringEntries } from './expiring-entries'
import { summarizeNearbyGroups, type AnnouncedGroup } from './nearby-groups'

export type { AnnouncedGroup } from './nearby-groups'

export const GROUP_BEACON_PORT = 47625
// Radmin VPN hands out 26.0.0.0/8 addresses, so this reaches every peer on the Radmin networks.
const RADMIN_BROADCAST_ADDRESS = '26.255.255.255'
const REPEAT_INTERVAL_MS = 5_000
const ENTRY_LIFETIME_MS = 15_000

export interface GroupBeaconEvents {
  onNearbyGroups(groups: NearbyGroup[]): void
  onJoinRequests(requests: JoinRequest[]): void
  onJoinDeclined(invite: GroupInvite): void
}

interface PendingJoinRequest {
  invite: GroupInvite
  request: JoinRequest
}

export class GroupBeacon {
  private readonly senderId = randomUUID()
  private readonly announcements: ExpiringEntries<AnnouncedGroup>
  private readonly joinRequests: ExpiringEntries<JoinRequest>
  // Requesters repeat until they see the answer, so answered logins stay muted while they keep asking.
  private readonly answeredLogins: ExpiringEntries<boolean>
  private socket?: Socket
  private isBound = false
  private repeatTimer?: NodeJS.Timeout
  private announced?: AnnouncedGroup
  private pendingRequest?: PendingJoinRequest
  private lastNearbyGroups = ''
  private lastJoinRequests = ''

  constructor(
    private readonly events: GroupBeaconEvents,
    now: () => number = Date.now
  ) {
    this.announcements = new ExpiringEntries(ENTRY_LIFETIME_MS, now)
    this.joinRequests = new ExpiringEntries(ENTRY_LIFETIME_MS, now)
    this.answeredLogins = new ExpiringEntries(ENTRY_LIFETIME_MS, now)
  }

  start(): void {
    if (this.socket) return
    const socket = createSocket({ type: 'udp4', reuseAddr: true })
    socket.on('error', (error) => {
      console.warn('Grupos por perto indisponíveis', error)
      this.closeSocket()
    })
    socket.on('message', (packet) => this.receive(packet))
    socket.bind(GROUP_BEACON_PORT, () => {
      socket.setBroadcast(true)
      this.isBound = true
      this.repeatActive()
    })
    this.socket = socket
    this.repeatTimer = setInterval(() => this.tick(), REPEAT_INTERVAL_MS)
  }

  announce(group: AnnouncedGroup | undefined): void {
    this.announced = group
    this.joinRequests.clear()
    this.answeredLogins.clear()
    this.publishChanges()
    this.repeatActive()
  }

  sendJoinRequest(invite: GroupInvite, request: JoinRequest): void {
    this.pendingRequest = { invite, request }
    this.repeatActive()
  }

  stopJoinRequest(): void {
    this.pendingRequest = undefined
  }

  answerJoinRequest(login: string, isAccepted: boolean): void {
    if (!this.announced?.isOwner) return
    this.joinRequests.delete(login)
    this.answeredLogins.set(login, isAccepted)
    this.sendAnswer(this.announced.invite, login, isAccepted)
    this.publishChanges()
  }

  close(): void {
    clearInterval(this.repeatTimer)
    this.repeatTimer = undefined
    this.closeSocket()
  }

  private closeSocket(): void {
    this.socket?.close()
    this.socket = undefined
    this.isBound = false
  }

  private tick(): void {
    this.repeatActive()
    this.publishChanges()
  }

  private repeatActive(): void {
    if (this.announced) this.send({ kind: 'announce', ...this.announced })
    if (this.pendingRequest) {
      const { invite, request } = this.pendingRequest
      this.send({ kind: 'join-request', owner: invite.owner, repo: invite.repo, ...request })
    }
  }

  private sendAnswer(invite: GroupInvite, login: string, isAccepted: boolean): void {
    this.send({ kind: 'join-answer', owner: invite.owner, repo: invite.repo, login, isAccepted })
  }

  private send(payload: BeaconPayload): void {
    if (!this.socket || !this.isBound) return
    this.socket.send(encodeBeaconMessage(payload, this.senderId), GROUP_BEACON_PORT, RADMIN_BROADCAST_ADDRESS, (error) => {
      if (error) console.warn('Aviso na rede do Radmin não enviado', error)
    })
  }

  private receive(packet: Buffer): void {
    const message = parseBeaconMessage(packet)
    if (!message || message.senderId === this.senderId) return
    if (message.kind === 'announce') {
      const { invite, playerName, isOwner } = message
      this.announcements.set(message.senderId, { invite, playerName, isOwner })
    }
    if (message.kind === 'join-request') this.receiveJoinRequest(message)
    if (message.kind === 'join-answer') this.receiveJoinAnswer(message)
    this.publishChanges()
  }

  private receiveJoinRequest(message: JoinRequestPayload): void {
    const group = this.announced
    if (!group?.isOwner || !isSameRepo(group.invite, message)) return
    const answer = this.answeredLogins.get(message.login)
    if (answer === undefined) {
      this.joinRequests.set(message.login, { login: message.login, playerName: message.playerName })
      return
    }
    this.answeredLogins.set(message.login, answer)
    this.sendAnswer(group.invite, message.login, answer)
  }

  private receiveJoinAnswer(message: JoinAnswerPayload): void {
    const pending = this.pendingRequest
    if (!pending || message.isAccepted) return
    if (message.login !== pending.request.login || !isSameRepo(pending.invite, message)) return
    this.pendingRequest = undefined
    this.events.onJoinDeclined(pending.invite)
  }

  private publishChanges(): void {
    const nearbyGroups = summarizeNearbyGroups(this.announcements.values())
    const nearbyKey = JSON.stringify(nearbyGroups)
    if (nearbyKey !== this.lastNearbyGroups) {
      this.lastNearbyGroups = nearbyKey
      this.events.onNearbyGroups(nearbyGroups)
    }
    const requests = this.joinRequests.values()
    const requestsKey = JSON.stringify(requests)
    if (requestsKey !== this.lastJoinRequests) {
      this.lastJoinRequests = requestsKey
      this.events.onJoinRequests(requests)
    }
  }
}
