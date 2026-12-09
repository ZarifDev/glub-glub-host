import { hostname as pcName } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import type { GroupNetwork, LocalProfile, TransferProgress } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { findActiveGroup } from '../../shared/world-repo'
import { getLogsDir } from '../app/file-log'
import { ensureEasyTier, getEasyTierPaths, type EasyTierPaths } from '../setup/easytier-runtime'
import { buildCoreLaunch, type CoreLaunch } from './core-launch'
import { CoreProcess } from './core-process'
import { listNetworkPeers, type NetworkPeer } from './peer-list'
import { virtualAddressFor } from './virtual-ip'

const PEER_POLL_INTERVAL_MS = 3_000
const OWN_IP_WAIT_MS = 30_000
const NETWORK_DOWN_MESSAGE = 'Rede do app desligada'
const DOWNLOADING_NETWORK_MESSAGE = 'Baixando a rede'
const NETWORK_DOWNLOAD_FAILED_MESSAGE = 'Rede não baixada'
const PERCENT = 100

function describeDownload({ doneBytes, totalBytes }: TransferProgress): string {
  if (!totalBytes) return DOWNLOADING_NETWORK_MESSAGE
  return `${DOWNLOADING_NETWORK_MESSAGE} ${Math.floor((doneBytes / totalBytes) * PERCENT)}%`
}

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
  private readonly installAbort = new AbortController()
  private installation?: Promise<EasyTierPaths>
  private installDetail?: string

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

  /** What the network check shows while the core is not installed yet; undefined once it is. */
  get setupDetail(): string | undefined {
    return this.installDetail
  }

  /** A failed download is tried again when the user retries the check. */
  retrySetup(): void {
    if (this.installDetail === NETWORK_DOWNLOAD_FAILED_MESSAGE) this.apply()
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
    await this.installation
    const deadline = Date.now() + OWN_IP_WAIT_MS
    for (let ip = this.ownIp; Date.now() < deadline; ip = this.ownIp) {
      if (ip) return ip
      await delay(PEER_POLL_INTERVAL_MS, undefined, { signal })
    }
    throw new RecoverableError(NETWORK_DOWN_MESSAGE, 'retry')
  }

  close(): void {
    this.installAbort.abort()
    this.join(undefined)
  }

  private apply(): void {
    if (!this.membership) {
      this.core.run(undefined)
      this.stopPolling()
      return
    }
    this.startPolling()
    this.install()
      .then(() => this.core.run(this.buildLaunch()))
      .catch((error) => console.warn('Rede do app não instalada', error))
  }

  private buildLaunch(): CoreLaunch | undefined {
    const { membership } = this
    return (
      membership &&
      buildCoreLaunch({
        network: membership.network,
        hostname: membership.login.toLowerCase(),
        virtualAddress: virtualAddressFor(membership.login, pcName()),
        forwardTo: this.forwardTarget,
        logDir: getLogsDir()
      })
    )
  }

  private install(): Promise<EasyTierPaths> {
    if (this.installation) return this.installation
    this.installDetail = DOWNLOADING_NETWORK_MESSAGE
    this.installation = ensureEasyTier(this.installAbort.signal, (progress) => {
      this.installDetail = describeDownload(progress)
    })
      .then((paths) => {
        this.installDetail = undefined
        return paths
      })
      .catch((error: unknown) => {
        this.installation = undefined
        this.installDetail = NETWORK_DOWNLOAD_FAILED_MESSAGE
        throw error
      })
    return this.installation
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
      const peers = await listNetworkPeers(getEasyTierPaths().cli)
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
