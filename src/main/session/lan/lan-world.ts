import { mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'
import type { ServerOptions } from '../../../shared/contract'
import { readFileIfExists, writeFileAtomic, writeJsonAtomic } from '../../storage/stored-file'
import type { HoldSaves } from '../../sync/world-sync'
import { offlineUuid } from '../../world/carry-player-data'
import { readLevelName } from '../../world/level-player-tag'
import { moveSingleplayerPlayer } from '../../world/singleplayer-player'
import { LEVEL_FILE } from '../../world/world-files'
import { isWorldOpen } from '../../world/world-lock'
import type { HostedServer } from '../minecraft/hosted-server'
import { MINECRAFT_PORT } from '../minecraft/server-files'
import type { ServerFailure, ServerLogEvent } from '../minecraft/server-log'
import { GameLogTail } from './lan-log'
import { LAN_CONFIG_PATH, LAN_SCRIPT, LAN_SCRIPT_PATH, type LanConfig } from './lan-script'
import { findScriptableGames, linkWorld, unlinkWorld } from './lan-world-links'

const POLL_MS = 1_000
const STOP_RESEND_MS = 5_000
// The script reads each one within a second; older ones only make the file grow.
const REMEMBERED_COMMANDS = 20
const SAVE_CONFIRM_TIMEOUT_MS = 2 * 60_000
const UNSUPPORTED_MESSAGE = 'Este modpack não abre em LAN'
const MISSING_WORLD_MESSAGE = 'Abra o servidor uma vez antes'
const NO_ANSWER_MESSAGE = 'O jogo não respondeu'

export interface LanLaunch {
  worldDir: string
  gameDirs: string[]
  playerName: string
  isOnlineMode: boolean
  options?: ServerOptions
}

/** Takes the script out of the games, also one left behind by a session the app did not see end. */
export async function removeLanFiles(gameDirs: string[]): Promise<void> {
  for (const dir of gameDirs) {
    await rm(join(dir, ...LAN_SCRIPT_PATH), { force: true })
    await rm(join(dir, ...LAN_CONFIG_PATH), { force: true })
  }
}

type EventListener = (event: ServerLogEvent, gameDir: string) => void

/** The group's world opened by the host's own game: ends when they leave it. */
export class LanWorld implements HostedServer {
  readonly isClosedByPlayer = true
  readonly failure?: ServerFailure
  readonly exited: Promise<void>
  private readonly listeners = new Set<EventListener>()
  private readonly tails: GameLogTail[]
  private isOpened = false
  private isEnded = false
  private links: string[] = []
  private commandCount = 0
  private timer?: NodeJS.Timeout
  private resolveExited!: () => void
  private queue: Promise<void> = Promise.resolve()

  private constructor(
    private readonly worldDir: string,
    private readonly gameDirs: string[],
    private readonly config: LanConfig,
    onEvent: EventListener
  ) {
    this.listeners.add(onEvent)
    this.tails = gameDirs.map((dir) => new GameLogTail(dir))
    this.exited = new Promise((resolve) => (this.resolveExited = resolve))
  }

  static async prepare(launch: LanLaunch, onEvent: EventListener): Promise<LanWorld> {
    const { worldDir, playerName, isOnlineMode, options } = launch
    const gameDirs = await findScriptableGames(launch.gameDirs)
    if (gameDirs.length === 0) throw new Error(UNSUPPORTED_MESSAGE)
    const level = await readFileIfExists(join(worldDir, LEVEL_FILE))
    const levelName = level && readLevelName(gunzipSync(level))
    if (!levelName) throw new Error(MISSING_WORLD_MESSAGE)
    const hostUuid = isOnlineMode ? undefined : offlineUuid(playerName)
    const config: LanConfig = { levelName, port: MINECRAFT_PORT, isOnlineMode, hostUuid, options, commands: [] }
    const world = new LanWorld(worldDir, gameDirs, config, onEvent)
    try {
      await world.install()
    } catch (error) {
      await world.end()
      throw error
    }
    return world
  }

  get hasReachedWorld(): boolean {
    return this.isOpened
  }

  sendCommand(line: string): void {
    this.config.commands = [...this.config.commands, { id: ++this.commandCount, at: Date.now(), line }].slice(-REMEMBERED_COMMANDS)
    this.writeConfig().catch((error) => console.warn('Comando não enviado ao jogo', line, error))
  }

  readonly holdSaves: HoldSaves = async (task) => {
    this.sendCommand('save-off')
    try {
      const saved = this.waitForSaved()
      this.sendCommand('save-all flush')
      await saved
      return await task()
    } finally {
      this.sendCommand('save-on')
    }
  }

  /** An open world is closed by the game itself; one never opened just stops being waited for. */
  async stop(): Promise<void> {
    // Asked again while it stays open: a game still loading the world has not read the first one.
    while (!this.isEnded && (await isWorldOpen(this.worldDir))) {
      this.sendCommand('stop')
      await Promise.race([this.exited, delay(STOP_RESEND_MS, undefined, { ref: false })])
    }
    await this.end()
    return this.exited
  }

  kill(): void {
    void this.end()
  }

  private async install(): Promise<void> {
    this.links = await linkWorld(this.worldDir, this.gameDirs)
    await this.writeConfig()
    for (const dir of this.gameDirs) {
      const script = join(dir, ...LAN_SCRIPT_PATH)
      await mkdir(dirname(script), { recursive: true })
      await writeFileAtomic(script, Buffer.from(LAN_SCRIPT))
    }
    await Promise.all(this.tails.map((tail) => tail.skipToEnd()))
    this.schedulePoll()
  }

  /** One write at a time: two renames over the same file fail on Windows. */
  private writeConfig(): Promise<void> {
    const write = async (): Promise<void> => {
      if (this.isEnded) return
      for (const dir of this.gameDirs) {
        const path = join(dir, ...LAN_CONFIG_PATH)
        await mkdir(dirname(path), { recursive: true })
        await writeJsonAtomic(path, this.config)
      }
    }
    this.queue = this.queue.then(write, write)
    return this.queue
  }

  private schedulePoll(): void {
    this.timer = setTimeout(() => {
      this.poll()
        .catch((error) => console.warn('Mundo em LAN não conferido', error))
        .finally(() => {
          if (!this.isEnded) this.schedulePoll()
        })
    }, POLL_MS)
  }

  private async poll(): Promise<void> {
    const isOpen = await isWorldOpen(this.worldDir)
    for (const tail of this.tails) {
      for (const { event, gameDir } of await tail.read()) {
        for (const listener of [...this.listeners]) listener(event, gameDir)
      }
    }
    if (this.isOpened && !isOpen) return this.end()
    this.isOpened ||= isOpen
  }

  private async end(): Promise<void> {
    if (this.isEnded) return
    this.isEnded = true
    clearTimeout(this.timer)
    try {
      await this.queue
      await removeLanFiles(this.gameDirs)
      await unlinkWorld(this.links)
      // What goes to the group carries nobody's inventory inside level.dat.
      if (!(await isWorldOpen(this.worldDir))) await moveSingleplayerPlayer(this.worldDir)
    } catch (error) {
      console.warn('Mundo em LAN não desfeito por completo', error)
    } finally {
      this.resolveExited()
    }
  }

  private waitForSaved(): Promise<void> {
    return new Promise((resolve, reject) => {
      const settle = (error?: Error): void => {
        clearTimeout(timer)
        this.listeners.delete(listener)
        if (error) reject(error)
        else resolve()
      }
      const listener: EventListener = (event) => {
        if (event.kind === 'saved') settle()
      }
      const timer = setTimeout(() => settle(new Error(NO_ANSWER_MESSAGE)), SAVE_CONFIRM_TIMEOUT_MS)
      this.listeners.add(listener)
      void this.exited.then(() => settle(new Error(NO_ANSWER_MESSAGE)))
    })
  }
}
