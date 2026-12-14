import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import type { HoldSaves } from '../../sync/world-sync'
import { clearServerPid, recordServerPid } from './orphan-server'
import { serverArguments, universeUserCache, type ServerLaunch } from './server-arguments'
import type { HostedServer } from './hosted-server'
import { parseServerLine, type ServerFailure, type ServerLogEvent } from './server-log'

const SAVE_CONFIRM_TIMEOUT_MS = 2 * 60_000
const FAILED_BOOT_EXIT_MS = 10_000
// Some mods keep Java alive long after the world is on disk.
const SAVED_EXIT_MS = 10_000
const MAX_BOOT_MS = 10 * 60_000
const NO_ANSWER_MESSAGE = 'O servidor não respondeu'
const CLOSED_MESSAGE = 'O servidor fechou'

type EventListener = (event: ServerLogEvent) => void

export class MinecraftServerProcess implements HostedServer {
  readonly isClosedByPlayer = false
  readonly exited: Promise<void>
  failure?: ServerFailure
  private readonly child: ChildProcessWithoutNullStreams
  private readonly listeners = new Set<EventListener>()
  private isWorldReached = false
  private isReady = false
  private isShuttingDown = false
  private exitTimer?: NodeJS.Timeout

  constructor(launch: ServerLaunch, onEvent: EventListener) {
    this.listeners.add(onEvent)
    this.child = spawn(launch.runtime.javaExecutable, serverArguments(launch), {
      cwd: launch.serverDir,
      windowsHide: true
    })
    const pid = this.child.pid
    if (pid) recordServerPid(pid).catch((error) => console.warn('PID do servidor não gravado', error))
    this.exited = new Promise<void>((resolve) => {
      this.child.once('exit', () => resolve())
      this.child.once('error', (error) => {
        console.error('Servidor não iniciou', error)
        resolve()
      })
    }).then(() => this.cleanUp(launch))
    // A broken stdin means the server can no longer be told to save or stop.
    this.child.stdin.on('error', () => this.child.kill())
    createInterface({ input: this.child.stdout }).on('line', (line) => this.emit(parseServerLine(line)))
    createInterface({ input: this.child.stderr }).on('line', (line) => this.emit(parseServerLine(line)))
  }

  /** False while only mods were loading: the world was never opened. */
  get hasReachedWorld(): boolean {
    return this.isWorldReached
  }

  sendCommand(command: string): void {
    if (this.child.stdin.writable) this.child.stdin.write(`${command}\n`)
  }

  readonly holdSaves: HoldSaves = async (task) => {
    this.sendCommand('save-off')
    try {
      const saved = this.waitFor('saved', SAVE_CONFIRM_TIMEOUT_MS)
      this.sendCommand('save-all flush')
      await saved
      return await task()
    } finally {
      this.sendCommand('save-on')
    }
  }

  /**
   * While mods are still loading the world is untouched, so Java is simply ended. A server that is
   * opening the world is let finish first: the timeout only counts once it can obey.
   */
  async stop(timeoutMs: number): Promise<void> {
    if (!this.hasReachedWorld) {
      this.child.kill()
      return this.exited
    }
    this.sendCommand('stop')
    if (!this.isReady) await this.waitFor('ready', MAX_BOOT_MS).catch((error) => console.warn('Servidor parado antes de abrir', error))
    const killTimer = setTimeout(() => this.child.kill(), timeoutMs)
    await this.exited
    clearTimeout(killTimer)
  }

  kill(): void {
    this.child.kill()
  }

  private async cleanUp(launch: ServerLaunch): Promise<void> {
    clearTimeout(this.exitTimer)
    await clearServerPid().catch((error) => console.warn('PID do servidor não removido', error))
    await rm(universeUserCache(launch), { force: true }).catch((error) => console.warn('Cache de nomes não removido', error))
  }

  private waitFor(kind: ServerLogEvent['kind'], timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const settle = (error?: Error): void => {
        clearTimeout(timer)
        this.listeners.delete(listener)
        if (error) reject(error)
        else resolve()
      }
      const listener: EventListener = (event) => {
        if (event.kind === kind) settle()
      }
      const timer = setTimeout(() => settle(new Error(NO_ANSWER_MESSAGE)), timeoutMs)
      this.listeners.add(listener)
      void this.exited.then(() => settle(new Error(CLOSED_MESSAGE)))
    })
  }

  private emit(event: ServerLogEvent | undefined): void {
    if (!event) return
    this.trackLifecycle(event)
    if (event.kind === 'failure') this.failure ??= event.failure
    // Mods can keep Java alive after the game gave up, and the session would wait on it forever.
    if (event.kind === 'failure' && event.failure === 'boot-failed') setTimeout(() => this.child.kill(), FAILED_BOOT_EXIT_MS)
    for (const listener of [...this.listeners]) listener(event)
  }

  private trackLifecycle({ kind }: ServerLogEvent): void {
    // A world that reaches "ready" was loaded, whether or not a mod changed the line announcing it.
    if (kind === 'world-loading' || kind === 'ready') this.isWorldReached = true
    if (kind === 'ready') this.isReady = true
    if (kind === 'shutting-down') this.isShuttingDown = true
    if (kind === 'all-saved' && this.isShuttingDown) this.exitTimer ??= setTimeout(() => this.child.kill(), SAVED_EXIT_MS)
  }
}
