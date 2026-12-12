import type { HostLock } from '../../shared/contract'
import { MS_PER_MINUTE } from '../../shared/initial-states'
import { isUploadLock } from '../../shared/host-lock'
import type { HostLease } from './host-lease'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { fetchOnlinePlayers } from './minecraft/server-list-ping'

const POLL_INTERVAL_MS = 15_000
const BOOT_GRACE_MINUTES = 15
// One lost ping over Radmin is common; only a second one in a row means the host is out of reach.
const UNREACHABLE_AFTER_FAILURES = 2
// A modded server needs minutes to load its mods before the port opens; until it first answers, silence is not a failure.
const BOOT_GRACE_MS = BOOT_GRACE_MINUTES * MS_PER_MINUTE

export interface RemoteHostView {
  lock: HostLock
  players: string[]
  isReachable: boolean
  /** The host holds the lock but its server has not answered yet. */
  isStarting: boolean
}

export interface RemoteHostWatchDeps {
  lease: Pick<HostLease, 'findRemoteHost'>
  onChange(view: RemoteHostView | undefined): void
}

/** Shows who hosts while this app is not hosting itself, from app start until the user opens the server. */
export class RemoteHostWatch {
  private timer?: NodeJS.Timeout
  private isRefreshing = false
  private failedPings = 0
  private pingedHostKey?: string
  private hasAnswered = false
  private watchingSince = Date.now()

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
    if (!lock) {
      this.pingedHostKey = undefined
      return undefined
    }
    if (isUploadLock(lock)) return { lock, players: [], isReachable: true, isStarting: false }
    const hostKey = `${lock.login}${lock.startedAt ?? ''}`
    if (hostKey !== this.pingedHostKey) {
      this.pingedHostKey = hostKey
      this.failedPings = 0
      this.hasAnswered = false
      this.watchingSince = Date.now()
    }
    const players = await this.ping(lock)
    const isBooting = !this.hasAnswered && Date.now() - this.watchingSince < BOOT_GRACE_MS
    return {
      lock,
      players,
      isReachable: isBooting || this.failedPings < UNREACHABLE_AFTER_FAILURES,
      isStarting: isBooting && this.failedPings > 0
    }
  }

  private async ping(lock: HostLock): Promise<string[]> {
    try {
      const players = await fetchOnlinePlayers(lock.radminIp, MINECRAFT_PORT)
      this.failedPings = 0
      this.hasAnswered = true
      return players
    } catch {
      this.failedPings++
      return []
    }
  }
}
