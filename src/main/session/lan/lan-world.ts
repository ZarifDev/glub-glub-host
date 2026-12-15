import { mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { ServerOptions } from '../../../shared/contract'
import { writeFileAtomic, writeJsonAtomic } from '../../storage/stored-file'
import type { HoldSaves } from '../../sync/world-sync'
import { offlineUuid } from '../../world/carry-player-data'
import { moveSingleplayerPlayer } from '../../world/singleplayer-player'
import { isWorldOpen } from '../../world/world-lock'
import type { HostedServer } from '../minecraft/hosted-server'
import { MINECRAFT_PORT } from '../minecraft/server-files'
import type { ServerFailure, ServerLogEvent } from '../minecraft/server-log'
import { GameLogTail } from './lan-log'
import { LAN_CONFIG_PATH, LAN_SCRIPT, LAN_SCRIPT_PATH, type LanConfig } from './lan-script'
import { bringWorldHome, bringWorldTo, findLastPlayedGame, findScriptableGames, levelNameOf } from './lan-world-place'

const POLL_MS = 1_000
const STOP_RESEND_MS = 5_000
// How often a game not yet known is looked for while nobody has opened the world.
const NEW_GAME_LOOKUP_MS = 5_000
// The script reads each one within a second; older ones only make the file grow.
const REMEMBERED_COMMANDS = 20
const SAVE_CONFIRM_TIMEOUT_MS = 2 * 60_000
const UNSUPPORTED_MESSAGE = 'Este modpack não abre em LAN'
const OUTDATED_GAME_MESSAGE = 'Feche o Minecraft e tente de novo'
const NO_GAME_READY_MESSAGE = 'Nenhum jogo aceitou o mundo'
// About two minutes: a game without the script never closes the world by itself.
const STOP_ATTEMPTS = 24
const MISSING_WORLD_MESSAGE = 'Abra o servidor uma vez antes'
const BUSY_WORLD_MESSAGE = 'Feche a pasta do mundo e tente de novo'
const BUSY_FOLDER_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])
const NO_ANSWER_MESSAGE = 'O jogo não respondeu'

export interface LanLaunch {
  worldDir: string
  gameDirs: string[]
  playerName: string
  isOnlineMode: boolean
  options?: ServerOptions
  /** The games running now that may open the world. */
  findOpenGames?(): Promise<string[]>
}

/** Takes the script out of the games, also one left behind by a session the app did not see end. */
export async function removeLanFiles(gameDirs: string[]): Promise<void> {
  for (const path of gameDirs.flatMap((dir) => [join(dir, ...LAN_SCRIPT_PATH), join(dir, ...LAN_CONFIG_PATH)])) {
    await rm(path, { force: true }).catch((error: unknown) => console.warn('Arquivo da LAN não removido', path, error))
  }
}

type EventListener = (event: ServerLogEvent, gameDir: string) => void

/** The group's world opened by the host's own game: ends when they leave it. */
export class LanWorld implements HostedServer {
  readonly isClosedByPlayer = true
  readonly failure?: ServerFailure
  readonly exited: Promise<void>
  private readonly listeners = new Set<EventListener>()
  private readonly tails: GameLogTail[] = []
  private isOpened = false
  private isEnded = false
  private readonly readyDirs = new Set<string>()
  private runningGames = new Set<string>()
  /** The game whose saves hold the world; only one can at a time. */
  private holder?: string
  private commandCount = 0
  private timer?: NodeJS.Timeout
  private resolveExited!: () => void
  private queue: Promise<void> = Promise.resolve()
  private lastGameLookup = Date.now()
  private adding: Promise<void> = Promise.resolve()
  private isAdding = false

  private constructor(
    private readonly worldDir: string,
    private readonly gameDirs: string[],
    private readonly config: LanConfig,
    onEvent: EventListener,
    private readonly findOpenGames?: () => Promise<string[]>
  ) {
    this.listeners.add(onEvent)
    this.exited = new Promise((resolve) => (this.resolveExited = resolve))
  }

  static async prepare(launch: LanLaunch, onEvent: EventListener): Promise<LanWorld> {
    const { worldDir, playerName, isOnlineMode, options } = launch
    // Every game was left out for holding the mods it had before this run.
    if (launch.gameDirs.length === 0) throw new Error(OUTDATED_GAME_MESSAGE)
    const gameDirs = await findScriptableGames(launch.gameDirs)
    if (gameDirs.length === 0) throw new Error(UNSUPPORTED_MESSAGE)
    const levelName = await levelNameOf(worldDir)
    if (!levelName) throw new Error(MISSING_WORLD_MESSAGE)
    const hostUuid = isOnlineMode ? undefined : offlineUuid(playerName)
    const config: LanConfig = { levelName, port: MINECRAFT_PORT, isOnlineMode, hostUuid, options, commands: [] }
    const world = new LanWorld(worldDir, gameDirs, config, onEvent, launch.findOpenGames)
    try {
      await world.install()
    } catch (error) {
      await world.end()
      const isBusy = BUSY_FOLDER_CODES.has((error as NodeJS.ErrnoException).code ?? '')
      throw isBusy ? new Error(BUSY_WORLD_MESSAGE, { cause: error }) : error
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
    for (let attempt = 0; attempt < STOP_ATTEMPTS && !this.isEnded && (await isWorldOpen(this.worldDir)); attempt++) {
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
    await this.writeConfig()
    for (const dir of this.gameDirs) await this.tryPrepareGame(dir)
    if (this.readyDirs.size === 0) throw new Error(NO_GAME_READY_MESSAGE)
    await this.lendWorld((await this.findOpenGames?.()) ?? [])
    this.schedulePoll()
  }

  /** The game opened last gets the world; with none told apart, the one played last. */
  private async lendWorld(running: string[]): Promise<void> {
    const isReady = (dir: string): boolean => this.readyDirs.has(dir.toLowerCase())
    const ready = running.filter(isReady)
    const opened = ready.filter((dir) => !this.runningGames.has(dir.toLowerCase()))
    const isHolderRunning = ready.some((dir) => dir.toLowerCase() === this.holder?.toLowerCase())
    // A launcher may not tell which folder its game uses, but that game's log is then the newest.
    const candidates = ready.length > 0 ? ready : this.gameDirs.filter(isReady)
    const target = (await findLastPlayedGame(opened)) ?? (isHolderRunning ? this.holder : await findLastPlayedGame(candidates))
    if (target && target !== this.holder) {
      await bringWorldTo(this.worldDir, target)
      this.holder = target
      console.log('Mundo em LAN na lista de', target)
    }
    // Only after the move, so one that failed is tried again.
    this.runningGames = new Set(ready.map((dir) => dir.toLowerCase()))
  }

  /** Trouble in one game does not keep the world from the others. */
  private async tryPrepareGame(dir: string): Promise<void> {
    try {
      await this.prepareGame(dir)
      this.readyDirs.add(dir.toLowerCase())
    } catch (error) {
      console.warn('Jogo não preparado para a LAN', dir, error)
    }
  }

  /** Makes one game able to open the world: the script and where its log stands. */
  private async prepareGame(dir: string): Promise<void> {
    const script = join(dir, ...LAN_SCRIPT_PATH)
    await mkdir(dirname(script), { recursive: true })
    await writeFileAtomic(script, Buffer.from(LAN_SCRIPT))
    const tail = new GameLogTail(dir)
    await tail.skipToEnd()
    this.tails.push(tail)
    // Tells which game folders can see the world when someone reports that theirs does not.
    console.log('Mundo em LAN disponível em', dir)
  }

  /** The player may open the game, from a folder never seen before, only after asking for LAN. */
  private async addOpenGames(): Promise<void> {
    if (!this.findOpenGames || Date.now() - this.lastGameLookup < NEW_GAME_LOOKUP_MS) return
    this.lastGameLookup = Date.now()
    const running = await this.findOpenGames()
    const unknown = running.filter((dir) => !this.readyDirs.has(dir.toLowerCase()))
    for (const dir of await findScriptableGames(unknown)) {
      if (this.isEnded) return
      // Listed first, so ending takes the script out even if preparing stops halfway.
      if (!this.gameDirs.includes(dir)) this.gameDirs.push(dir)
      await this.writeConfig()
      await this.tryPrepareGame(dir)
    }
    if (!this.isEnded && !(await isWorldOpen(this.worldDir))) await this.lendWorld(running)
  }

  /** One write at a time: two renames over the same file fail on Windows. */
  private writeConfig(): Promise<void> {
    const write = async (): Promise<void> => {
      if (this.isEnded) return
      for (const dir of this.gameDirs) {
        const path = join(dir, ...LAN_CONFIG_PATH)
        try {
          await mkdir(dirname(path), { recursive: true })
          await writeJsonAtomic(path, this.config)
        } catch (error) {
          console.warn('Ajuste da LAN não gravado', path, error)
        }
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
    // Not awaited: looking through mods takes a while, and the log and the world are watched meanwhile.
    if (!this.isOpened && !this.isAdding) {
      this.isAdding = true
      this.adding = this.addOpenGames()
        .catch((error: unknown) => console.warn('Jogo aberto não preparado', error))
        .finally(() => (this.isAdding = false))
    }
    const isOpen = await isWorldOpen(this.worldDir)
    for (const tail of this.tails) {
      for (const { event, gameDir } of await tail.read()) {
        // The script goes by the level name, which an old copy of the world also carries. Asked after the log
        // was read, so a world opened in between is not taken for a wrong one.
        if (event.kind === 'ready' && !(await isWorldOpen(this.worldDir))) {
          this.sendCommand('wrong-world')
          continue
        }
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
      await this.adding
      await this.queue
      await removeLanFiles(this.gameDirs)
      // Still open after giving up: it stays in that game until the next look at the world.
      await bringWorldHome(this.worldDir)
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
