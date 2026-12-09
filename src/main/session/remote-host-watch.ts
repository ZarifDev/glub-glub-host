import type { HostLock } from '../../shared/contract'
import { NO_SERVER_ADDRESS, type HostLease } from './host-lease'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { fetchOnlinePlayers } from './minecraft/server-list-ping'

const POLL_INTERVAL_MS = 15_000
// One lost ping over Radmin is common; only a second one in a row means the host is out of reach.
const UNREACHABLE_AFTER_FAILURES = 2

export interface RemoteHostView {
  lock: HostLock
  players: string[]
  isReachable: boolean
}

export interface RemoteHostWatchDeps {
  lease: Pick<HostLease, 'findRemoteHost'>
  onChange(view: RemoteHostView | undefined): void
}

/** Shows who hosts while this app is not hosting itself, from app start until the user presses Jogar. */
export class RemoteHostWatch {
  private timer?: NodeJS.Timeout
  private isRefreshing = false
  private failedPings = 0
  private pingedLogin?: string

  constructor(private readonly deps: RemoteHostWatchDeps) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.refresh(), POLL_INTERVAL_MS)
    void this.refresh()
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
  }

  private async refresh(): Promise<void> {
    if (this.isRefreshing) return
    this.isRefreshing = true
    try {
      const view = await this.findView()
      if (this.timer) this.deps.onChange(view)
    } catch (error) {
      console.warn('Trava não lida, nova tentativa', error)
    } finally {
      this.isRefreshing = false
    }
  }

  private async findView(): Promise<RemoteHostView | undefined> {
    const lock = await this.deps.lease.findRemoteHost()
    if (!lock) return undefined
    if (lock.radminIp === NO_SERVER_ADDRESS) return { lock, players: [], isReachable: true }
    if (lock.login !== this.pingedLogin) {
      this.pingedLogin = lock.login
      this.failedPings = 0
    }
    const players = await this.ping(lock)
    return { lock, players, isReachable: this.failedPings < UNREACHABLE_AFTER_FAILURES }
  }

  private async ping(lock: HostLock): Promise<string[]> {
    try {
      const players = await fetchOnlinePlayers(lock.radminIp, MINECRAFT_PORT)
      this.failedPings = 0
      return players
    } catch {
      this.failedPings++
      return []
    }
  }
}
