import { hostname as pcName } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import type { GroupNetwork, LocalProfile } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { findActiveGroup } from '../../shared/world-repo'
import { getEasyTierCliPath } from '../app/app-paths'
import { getLogsDir } from '../app/file-log'
import { buildCoreLaunch } from './core-launch'
import { CoreProcess } from './core-process'
import { listNetworkPeers, type NetworkPeer } from './peer-list'
import { virtualAddressFor } from './virtual-ip'

const PEER_POLL_INTERVAL_MS = 3_000
const OWN_IP_WAIT_MS = 30_000
const NETWORK_DOWN_MESSAGE = 'Rede do app desligada'

export interface NetworkMembership {
  network: GroupNetwork
  login: string
}

export function networkMembershipOf(profile: LocalProfile): NetworkMembership | undefined {
  const network = findActiveGroup(profile)?.network
  const login = profile.account?.login
  return network && login ? { network, login } : undefined
}

/** The active group's EasyTier network: the core process, who is online in it and where Minecraft is forwarded. */
export class VirtualNetwork {
  private readonly core = new CoreProcess()
  private membership?: NetworkMembership
  private forwardTarget?: string
  private peers: NetworkPeer[] = []
  private pollTimer?: NodeJS.Timeout
  private isPolling = false
  private isAnswering = true

  join(membership: NetworkMembership | undefined): void {
    this.membership = membership
    this.apply()
  }

  /** easytier-cli 2.6.4 cannot rebind a forward port it already used, so a new host restarts the core instead. */
  forwardTo(hostIp: string): void {
    if (hostIp === this.forwardTarget) return
    this.forwardTarget = hostIp
    this.apply()
  }

  /** Known once the core answers, which also means it runs. */
  get ownIp(): string | undefined {
    return this.peers.find((peer) => peer.isLocal)?.ipv4
  }

  /** Lowercase logins: the core's hostname is the GitHub login. */
  onlineLogins(): Set<string> {
    return new Set(this.peers.filter((peer) => !peer.isLocal).map((peer) => peer.hostname.toLowerCase()))
  }

  isPeerOnline(ip: string): boolean {
    return this.peers.some((peer) => !peer.isLocal && peer.ipv4 === ip)
  }

  async waitForOwnIp(signal: AbortSignal): Promise<string> {
    const deadline = Date.now() + OWN_IP_WAIT_MS
    for (let ip = this.ownIp; Date.now() < deadline; ip = this.ownIp) {
      if (ip) return ip
      await delay(PEER_POLL_INTERVAL_MS, undefined, { signal })
    }
    throw new RecoverableError(NETWORK_DOWN_MESSAGE, 'retry')
  }

  close(): void {
    this.join(undefined)
  }

  private apply(): void {
    const { membership } = this
    this.core.run(
      membership &&
        buildCoreLaunch({
          network: membership.network,
          hostname: membership.login.toLowerCase(),
          virtualAddress: virtualAddressFor(membership.login, pcName()),
          forwardTo: this.forwardTarget,
          logDir: getLogsDir()
        })
    )
    if (membership) this.startPolling()
    else this.stopPolling()
  }

  private startPolling(): void {
    this.pollTimer ??= setInterval(() => void this.poll(), PEER_POLL_INTERVAL_MS)
  }

  private stopPolling(): void {
    clearInterval(this.pollTimer)
    this.pollTimer = undefined
    this.peers = []
  }

  private async poll(): Promise<void> {
    if (this.isPolling) return
    this.isPolling = true
    try {
      const peers = await listNetworkPeers(getEasyTierCliPath())
      if (this.pollTimer) this.peers = peers
      this.isAnswering = true
    } catch (error) {
      // A restarting core does not answer for a few seconds; only the first failure in a row is logged.
      if (this.isAnswering) console.warn('Rede do app sem resposta', error)
      this.isAnswering = false
      this.peers = []
    } finally {
      this.isPolling = false
    }
  }
}
