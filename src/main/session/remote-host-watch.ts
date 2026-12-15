import { setTimeout as delay } from 'node:timers/promises'
import type { HostLock } from '../../shared/contract'
import { HOST_BRIDGE_PORT, type Endpoint, type GuestBridge } from '../bridge/bridge'
import { MS_PER_MINUTE } from '../../shared/initial-states'
import { isUploadLock } from '../../shared/host-lock'
import type { HostLease } from './host-lease'
import { fetchOnlinePlayers } from './minecraft/server-list-ping'
import { MINECRAFT_PORT } from './minecraft/server-files'
import { RouteChooser, type Route } from './route-choice'

const STATUS_INTERVAL_MS = 5_000
const ROUTE_INTERVAL_MS = 15_000
const BRIDGE_HOST = '127.0.0.1'
const BOOT_GRACE_MINUTES = 15
// How much longer the bridge is waited for once the host has answered directly: a host without it would cost a whole timeout.
const BRIDGE_PREFERENCE_MS = 1_000
// One lost ping over Radmin is common; only a second one in a row means the host is out of reach.
const UNREACHABLE_AFTER_FAILURES = 2
// A modded server needs minutes to load its mods before the port opens; until it first answers, silence is not a failure.
const BOOT_GRACE_MS = BOOT_GRACE_MINUTES * MS_PER_MINUTE

export interface RemoteHostView {
  lock: HostLock
  players: string[]
  /** The address to join by; unset until the server answers. */
  address?: string
  isReachable: boolean
  /** The host holds the lock but its server has not answered yet. */
  isStarting: boolean
}

export interface RemoteHostWatchDeps {
  lease: Pick<HostLease, 'findRemoteHost'>
  onChange(view: RemoteHostView | undefined): void
  /** Lets a game survive a dropped connection to the host. */
  openBridge?(paths: () => (Endpoint | undefined)[], direct: () => Endpoint | undefined): Promise<GuestBridge>
}

/** Shows who hosts while this app is not hosting itself, from app start until the user opens the server. */
export class RemoteHostWatch {
  private timer?: NodeJS.Timeout
  private isRefreshing = false
  private isCheckingPlayers = false
  private currentView?: RemoteHostView
  private nextRouteCheck = 0
  private failedPings = 0
  private pingedHostKey?: string
  private address?: string
  private routes = new RouteChooser()
  private watchingSince = Date.now()
  private bridge?: Promise<GuestBridge | undefined>
  private opened?: GuestBridge
  private bridgedLock?: HostLock

  constructor(private readonly deps: RemoteHostWatchDeps) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.refresh(), STATUS_INTERVAL_MS)
    void this.refresh()
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
    this.currentView = undefined
    this.nextRouteCheck = 0
  }

  /** Stops watching and lets go of the bridge, which otherwise outlives a pause: a game may be using it. */
  dispose(): void {
    this.stop()
    void this.release()
  }

  /** Frees the game's port, which this PC's own server is about to take. */
  async release(): Promise<void> {
    const bridge = this.bridge
    this.bridge = undefined
    this.opened = undefined
    ;(await bridge)?.close()
  }

  get isCarryingGame(): boolean {
    return this.opened?.isCarryingGame() ?? false
  }

  /** The bridge's address when the host answers through it; an older host has none and is joined directly. */
  private async bridged(lock: HostLock): Promise<Route | undefined> {
    // A look that was still under way when this PC began hosting must not take the port back.
    if (!this.timer) return undefined
    this.bridgedLock = lock
    this.bridge ??= this.deps.openBridge?.(
      () => [{ host: this.bridgedLock!.radminIp, port: HOST_BRIDGE_PORT }, this.bridgedLock!.tunnel],
      // A tunnel only exists on a bridge, even from a host that does not say it has one.
      () => (this.bridgedLock!.hasBridge || this.bridgedLock!.tunnel ? undefined : { host: this.bridgedLock!.radminIp, port: MINECRAFT_PORT })
    ).catch((error: unknown) => {
      console.warn('Ponte não aberta, entrada direta', error)
      // Tried again on the next look.
      this.bridge = undefined
      return undefined
    })
    const opening = this.bridge
    const bridge = await opening
    if (!bridge || opening !== this.bridge) return undefined
    this.opened = bridge
    try {
      const players = await fetchOnlinePlayers(BRIDGE_HOST, bridge.port)
      // The port is left out when it is the game's own, so the address is the same text everyone has.
      return { address: bridge.port === MINECRAFT_PORT ? 'localhost' : `localhost:${bridge.port}`, players }
    } catch {
      return undefined
    }
  }

  private async refresh(): Promise<void> {
    if (!this.timer || this.isRefreshing) return
    if (Date.now() < this.nextRouteCheck) {
      if (this.currentView) await this.refreshPlayers(this.currentView)
      return
    }
    const timer = this.timer
    this.currentView = undefined
    this.nextRouteCheck = Date.now() + ROUTE_INTERVAL_MS
    this.isRefreshing = true
    try {
      const view = await this.findView(timer)
      if (timer !== this.timer) return
      this.currentView = view
      if (!view || view.isStarting || isUploadLock(view.lock)) this.nextRouteCheck = 0
      this.deps.onChange(view)
    } catch (error) {
      console.warn('Trava não lida, nova tentativa', error)
    } finally {
      this.isRefreshing = false
      if (this.timer && timer !== this.timer) void this.refresh()
    }
  }

  private async refreshPlayers(view: RemoteHostView): Promise<void> {
    if (this.isCheckingPlayers || !view.address || this.failedPings) return
    const bridge = view.address === view.lock.radminIp || view.address === view.lock.relayAddress ? undefined : this.opened
    this.isCheckingPlayers = true
    try {
      const players = await fetchOnlinePlayers(bridge ? BRIDGE_HOST : view.address, bridge?.port ?? MINECRAFT_PORT)
      if (this.currentView !== view) return
      if (players.length === view.players.length && players.every((name, index) => view.players[index] === name)) return
      this.currentView = { ...view, players }
      this.deps.onChange(this.currentView)
    } catch (error) {
      console.warn('Jogadores não atualizados', error)
    } finally {
      this.isCheckingPlayers = false
    }
  }

  private async findView(timer: NodeJS.Timeout): Promise<RemoteHostView | undefined> {
    const lock = await this.deps.lease.findRemoteHost()
    if (timer !== this.timer) return undefined
    if (!lock) {
      this.pingedHostKey = undefined
      return undefined
    }
    if (isUploadLock(lock)) return { lock, players: [], isReachable: true, isStarting: false }
    const hostKey = `${lock.login}${lock.startedAt ?? ''}`
    if (hostKey !== this.pingedHostKey) {
      this.pingedHostKey = hostKey
      this.failedPings = 0
      this.address = undefined
      this.routes = new RouteChooser()
      this.watchingSince = Date.now()
      // Who hosts is known already, so it is shown before the server is asked anything.
      if (this.timer) this.deps.onChange({ lock, players: [], isReachable: true, isStarting: false })
    }
    const route = await this.ping(lock)
    if (timer !== this.timer) return undefined
    if (route) {
      this.failedPings = 0
      this.address = route.address
    } else {
      this.failedPings++
    }
    const isBooting = !this.address && Date.now() - this.watchingSince < BOOT_GRACE_MS
    return {
      lock,
      players: route?.players ?? [],
      address: this.address,
      isReachable: isBooting || this.failedPings < UNREACHABLE_AFTER_FAILURES,
      isStarting: isBooting && this.failedPings > 0
    }
  }

  private async ping(lock: HostLock): Promise<Route | undefined> {
    try {
      // The bridge already takes whatever arrives first, so it is preferred; the rest is for hosts without it.
      // Asked together, and a direct answer waits only a moment for the bridge.
      const bridged = this.bridged(lock)
      const direct = this.routes.find(lock)
      const preferred = await Promise.race([
        bridged,
        direct.then(
          () => delay(BRIDGE_PREFERENCE_MS, undefined, { ref: false }),
          () => bridged
        )
      ])
      return preferred ?? (await direct)
    } catch {
      return undefined
    }
  }
}
