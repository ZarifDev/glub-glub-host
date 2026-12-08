import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { GroupInvite, GroupSettings, HostLock, RuntimePaths, SessionPhase, SessionStatus, TransferProgress } from '../../shared/contract'
import { GitHubClient } from '../github/github-client'
import { SETTINGS_FILE } from '../group/repo-layout'
import { HostLockStore, isLockStale, isSameHost } from './host-lock'
import { listLocalFiles } from './local-files'
import { MinecraftServerProcess } from './minecraft-server'
import { prepareServerFiles } from './server-files'
import { fetchOnlinePlayers } from './server-list-ping'
import type { ServerLogEvent } from './server-log'
import { isPortOpen } from './tcp-probe'
import { backupWorld } from './world-backup'
import { pullWorld, pushFiles } from './world-sync'

const MINECRAFT_PORT = 25565
const PORT_PROBE_TIMEOUT_MS = 3_000
const HEARTBEAT_INTERVAL_MS = 5 * 60_000
const SNAPSHOT_INTERVAL_MS = 15 * 60_000
const REMOTE_POLL_INTERVAL_MS = 15_000
const IDLE_WATCH_INTERVAL_MS = 30_000
const SAVE_CONFIRM_TIMEOUT_MS = 2 * 60_000
const SERVER_STOP_TIMEOUT_MS = 60_000
const IDLE_PHASES: SessionPhase[] = ['idle', 'error']

export interface PlaySessionDeps {
  invite: GroupInvite
  token: string
  playerName: string
  serverDir: string
  findRadminIp(): Promise<string | undefined>
  ensureRuntime(
    settings: GroupSettings,
    onProgress: (progress: TransferProgress, message: string) => void,
    signal: AbortSignal
  ): Promise<RuntimePaths>
  publishStatus(status: SessionStatus): void
}

interface HostingRun {
  server: MinecraftServerProcess
  snapshotTimer: NodeJS.Timeout
  finished?: Promise<void>
  snapshot?: Promise<void>
  isStopRequested: boolean
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const isAbortError = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError'

export class PlaySession {
  private readonly client: GitHubClient
  private readonly lockStore: HostLockStore
  private phase: SessionPhase = 'idle'
  private players = new Set<string>()
  private shownHost?: HostLock
  private ownLock?: HostLock
  private lockSha = ''
  private hosting?: HostingRun
  private remotePoll?: NodeJS.Timeout
  private heartbeat?: NodeJS.Timeout
  private idleWatch?: NodeJS.Timeout
  private isIdleWatchEnabled = false
  private preparing?: { abort: AbortController; run: Promise<void> }

  constructor(private readonly deps: PlaySessionDeps) {
    this.client = GitHubClient.forRepo(deps.invite, deps.token)
    this.lockStore = new HostLockStore(this.client)
  }

  async play(): Promise<void> {
    const isWatchingIdle = this.phase === 'remote-host' && !this.remotePoll
    if (!IDLE_PHASES.includes(this.phase) && !isWatchingIdle) return
    this.pauseIdleWatch()
    const abort = new AbortController()
    this.publish('checking')
    const run = this.claimOrWatch(abort.signal).catch((error: unknown) =>
      isAbortError(error) ? this.toIdle() : this.fail(describeError(error))
    )
    this.preparing = { abort, run }
    await run
    this.preparing = undefined
  }

  /** Shows who hosts while the app sits idle, without the user pressing Jogar. */
  startWatching(): void {
    this.isIdleWatchEnabled = true
    this.resumeIdleWatch()
  }

  stopWatching(): void {
    this.isIdleWatchEnabled = false
    this.pauseIdleWatch()
  }

  async stop(): Promise<void> {
    if (this.preparing) {
      this.preparing.abort.abort()
      await this.preparing.run
    }
    if (this.phase === 'remote-host') return this.toIdle()
    const hosting = this.hosting
    if (!hosting) return
    hosting.isStopRequested = true
    this.publish('stopping')
    await hosting.server.stop(SERVER_STOP_TIMEOUT_MS)
    await hosting.finished
  }

  private async claimOrWatch(signal: AbortSignal): Promise<void> {
    const radminIp = await this.deps.findRadminIp()
    if (!radminIp) throw new Error('Radmin VPN desconectado')
    const ownLock = { playerName: this.deps.playerName, radminIp, heartbeatAt: new Date().toISOString() }
    const current = await this.lockStore.read()
    // Our own lock means the last session ended without uploading: local files are the newest world.
    const isResuming = current !== undefined && isSameHost(current.lock, ownLock)
    const isHostedElsewhere = current !== undefined && !isResuming && (await this.isHostAlive(current.lock))
    signal.throwIfAborted()
    if (isHostedElsewhere) return this.watchRemote(current.lock)
    const sha = await this.lockStore.write(ownLock, current?.sha)
    if (!sha) return this.watchWinner()
    this.ownLock = ownLock
    this.lockSha = sha
    await this.host(isResuming, signal)
  }

  private async isHostAlive(lock: HostLock): Promise<boolean> {
    if (!isLockStale(lock, new Date())) return true
    // A stale heartbeat may only mean the host lost internet while still serving over Radmin.
    return isPortOpen(lock.radminIp, MINECRAFT_PORT, PORT_PROBE_TIMEOUT_MS)
  }

  private async watchWinner(): Promise<void> {
    const winner = await this.lockStore.read()
    if (!winner) throw new Error('Outro jogador está abrindo o servidor. Tente de novo.')
    this.watchRemote(winner.lock)
  }

  private async host(isResuming: boolean, signal: AbortSignal): Promise<void> {
    let isRemoteWorldCurrent = !isResuming
    let settings: GroupSettings
    let runtime: RuntimePaths
    this.heartbeat = setInterval(() => void this.renewLock(), HEARTBEAT_INTERVAL_MS)
    try {
      signal.throwIfAborted()
      if (isResuming) {
        await this.pushWorld('saving', 'Mundo retomado')
        isRemoteWorldCurrent = true
      } else {
        await pullWorld(this.client, this.deps.serverDir, (progress) => this.publish('downloading', { progress }), signal)
      }
      signal.throwIfAborted()
      settings = JSON.parse(await readFile(join(this.deps.serverDir, SETTINGS_FILE), 'utf8')) as GroupSettings
      runtime = await this.deps.ensureRuntime(
        settings,
        (progress, message) => this.publish('downloading', { progress, message }),
        signal
      )
      await prepareServerFiles(this.deps.serverDir)
      signal.throwIfAborted()
    } catch (error) {
      clearInterval(this.heartbeat)
      if (isRemoteWorldCurrent) await this.releaseAfterFailure(error)
      throw error
    }
    this.startServer(runtime, settings.memoryMb)
  }

  private async releaseAfterFailure(cause: unknown): Promise<void> {
    try {
      await this.lockStore.release(this.lockSha)
    } catch (releaseError) {
      throw new Error(`${describeError(cause)} (trava não liberada: ${describeError(releaseError)})`, { cause })
    }
  }

  private startServer(runtime: RuntimePaths, memoryMb: number): void {
    this.shownHost = this.ownLock
    this.publish('starting')
    const server = new MinecraftServerProcess({ runtime, memoryMb, serverDir: this.deps.serverDir }, (event) =>
      this.onServerEvent(event)
    )
    const hosting: HostingRun = {
      server,
      isStopRequested: false,
      snapshotTimer: setInterval(() => this.saveSnapshot(hosting), SNAPSHOT_INTERVAL_MS)
    }
    hosting.finished = server.exited.then(() => this.finishHosting(hosting))
    this.hosting = hosting
  }

  private onServerEvent(event: ServerLogEvent): void {
    if (event.kind === 'saved') return
    if (event.kind === 'joined') this.players.add(event.playerName)
    if (event.kind === 'left') this.players.delete(event.playerName)
    if (event.kind === 'ready' || this.phase === 'hosting') this.publish('hosting')
  }

  private async renewLock(): Promise<void> {
    if (!this.ownLock) return
    try {
      const renewed = { ...this.ownLock, heartbeatAt: new Date().toISOString() }
      const sha = await this.lockStore.write(renewed, this.lockSha)
      if (!sha) throw new Error('outro jogador mexeu na trava')
      this.lockSha = sha
    } catch (error) {
      this.publishHostingNotice(`Trava não renovada: ${describeError(error)}`)
    }
  }

  private saveSnapshot(hosting: HostingRun): void {
    if (hosting.snapshot || this.phase !== 'hosting') return
    hosting.snapshot = this.runSnapshot(hosting.server)
      .catch((error) => this.publishHostingNotice(`Cópia não salva: ${describeError(error)}`))
      .finally(() => {
        hosting.snapshot = undefined
      })
  }

  private async runSnapshot(server: MinecraftServerProcess): Promise<void> {
    server.sendCommand('save-off')
    try {
      const saved = server.waitFor('saved', SAVE_CONFIRM_TIMEOUT_MS)
      server.sendCommand('save-all flush')
      await saved
      await this.pushWorld('hosting', 'Cópia automática')
    } finally {
      server.sendCommand('save-on')
    }
  }

  private async finishHosting(hosting: HostingRun): Promise<void> {
    clearInterval(hosting.snapshotTimer)
    await hosting.snapshot
    clearInterval(this.heartbeat)
    this.hosting = undefined
    this.players.clear()
    const crashMessage = hosting.isStopRequested
      ? undefined
      : ['O servidor fechou sozinho', hosting.server.lastErrorLine].filter(Boolean).join(': ')
    try {
      this.publish('saving')
      await backupWorld(this.deps.serverDir, new Date())
      await this.pushWorld('saving', 'Mundo salvo')
      await this.lockStore.release(this.lockSha)
    } catch (error) {
      // The lock stays ours so the next "Jogar" resumes by uploading this local world.
      return this.fail(`Mundo não enviado: ${describeError(error)}. Clique em Jogar para tentar de novo.`)
    }
    if (crashMessage) this.fail(crashMessage)
    else this.toIdle()
  }

  private async pushWorld(phase: 'saving' | 'hosting', commitTitle: string): Promise<void> {
    await this.confirmLockOwnership()
    const files = await listLocalFiles(this.deps.serverDir)
    await pushFiles(this.client, files, `${commitTitle} por ${this.deps.playerName}`, (progress) => {
      if (phase === 'saving' || this.phase === 'hosting') this.publish(phase, { progress })
    })
  }

  private async confirmLockOwnership(): Promise<void> {
    const current = await this.lockStore.read()
    if (!current || !this.ownLock || !isSameHost(current.lock, this.ownLock)) {
      throw new Error('Outro jogador assumiu o servidor')
    }
    this.lockSha = current.sha
  }

  private watchRemote(lock: HostLock): void {
    this.shownHost = lock
    this.publish('remote-host')
    void this.refreshRemote()
    this.remotePoll = setInterval(() => void this.refreshRemote(), REMOTE_POLL_INTERVAL_MS)
  }

  private async refreshRemote(): Promise<void> {
    let current
    try {
      current = await this.lockStore.read()
    } catch (error) {
      if (this.phase === 'remote-host') this.publish('remote-host', { message: describeError(error) })
      return
    }
    if (this.phase !== 'remote-host') return
    if (!current) return this.toIdle()
    await this.showRemoteHost(current.lock, () => this.phase === 'remote-host')
  }

  private async showRemoteHost(lock: HostLock, isStillShown: () => boolean): Promise<void> {
    let players: string[] = []
    let message: string | undefined
    try {
      players = await fetchOnlinePlayers(lock.radminIp, MINECRAFT_PORT)
    } catch (error) {
      message = describeError(error)
    }
    if (!isStillShown()) return
    this.shownHost = lock
    this.players = new Set(players)
    this.publish('remote-host', { message })
  }

  private resumeIdleWatch(): void {
    if (!this.isIdleWatchEnabled || this.idleWatch) return
    this.idleWatch = setInterval(() => void this.refreshIdle(), IDLE_WATCH_INTERVAL_MS)
    void this.refreshIdle()
  }

  private pauseIdleWatch(): void {
    clearInterval(this.idleWatch)
    this.idleWatch = undefined
  }

  private async refreshIdle(): Promise<void> {
    let host: HostLock | undefined
    try {
      host = await this.findLiveRemoteHost()
    } catch (error) {
      console.warn('Trava do servidor não lida', error)
      return
    }
    if (!this.idleWatch) return
    if (host) return this.showRemoteHost(host, () => this.idleWatch !== undefined)
    if (this.phase === 'remote-host') this.toIdle()
  }

  // Our own leftover lock is not a remote host: Jogar resumes it by uploading the local world.
  private async findLiveRemoteHost(): Promise<HostLock | undefined> {
    const current = await this.lockStore.read()
    if (!current || current.lock.playerName === this.deps.playerName) return undefined
    return (await this.isHostAlive(current.lock)) ? current.lock : undefined
  }

  private publishHostingNotice(message: string): void {
    if (this.phase === 'hosting') this.publish('hosting', { message })
  }

  private stopRemotePoll(): void {
    clearInterval(this.remotePoll)
    this.remotePoll = undefined
  }

  private toIdle(): void {
    this.stopRemotePoll()
    this.players.clear()
    this.shownHost = undefined
    this.publish('idle')
    this.resumeIdleWatch()
  }

  private fail(message: string): void {
    this.stopRemotePoll()
    this.players.clear()
    this.shownHost = undefined
    this.publish('error', { message })
  }

  private publish(phase: SessionPhase, extra: Pick<SessionStatus, 'message' | 'progress'> = {}): void {
    this.phase = phase
    this.deps.publishStatus({ phase, host: this.shownHost, players: [...this.players], ...extra })
  }
}
