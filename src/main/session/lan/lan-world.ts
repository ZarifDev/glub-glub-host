import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { ServerOptions } from '../../../shared/contract'
import { MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { folderKey } from '../../storage/folder-key'
import { untilAborted } from '../../storage/until-aborted'
import { moveSingleplayerPlayer } from '../../world/singleplayer-player'
import { isWorldOpen } from '../../world/world-lock'
import type { HostedServer } from '../minecraft/hosted-server'
import { freeMemoryMb } from '../minecraft/memory-budget'
import { chunkDistances, MINECRAFT_PORT } from '../minecraft/server-files'
import type { ServerFailure, ServerLogEvent } from '../minecraft/server-log'
import type { LanAgent, LanGame, StartLanAgent } from './lan-agent'
import { GameLogTail } from './lan-log'
import { bringWorldHome, bringWorldTo, BUSY_FOLDER_CODES, findLastPlayedGame, levelNameOf, placeNameOf } from './lan-world-place'

const POLL_MS = 1_000
const EVENT_OF_WORD: Partial<Record<string, 'ready' | 'lan-failed' | 'game-window'>> = {
  open: 'ready',
  failed: 'lan-failed',
  hidden: 'game-window',
  shown: 'game-window'
}
const LOAD_LOG_INTERVAL_MS = 30_000
const GC_LOG_THRESHOLD_MS = 100
const STOP_RESEND_MS = 5_000
// How often a game not yet known is looked for while nobody has opened the world.
const NEW_GAME_LOOKUP_MS = 5_000
const OUTDATED_GAME_MESSAGE = 'Feche o Minecraft e tente de novo'
const NO_GAME_READY_MESSAGE = 'Nenhum jogo aceitou o mundo'
// About two minutes: a game without the agent never closes the world by itself.
const STOP_ATTEMPTS = 24
const MISSING_WORLD_MESSAGE = 'Abra o servidor uma vez antes'
const BUSY_WORLD_MESSAGE = 'Feche a pasta do mundo e tente de novo'

export interface LanLaunch {
  worldDir: string
  gameDirs: string[]
  isOnlineMode: boolean
  options?: ServerOptions
  startAgent: StartLanAgent
  signal?: AbortSignal
  onWorldListed?(): void
  /** The games running now that may open the world. */
  findOpenGames?(reachedDirs?: string[]): Promise<string[]>
}

// What versions up to 0.1.57 put in the games: a script that would open the world a second time.
const OLD_SCRIPT_FILES = [
  ['kubejs', 'server_scripts', 'glub_glub_lan.js'],
  ['kubejs', 'config', 'glub_glub_lan.json']
]

export async function removeLanFiles(gameDirs: string[]): Promise<void> {
  for (const path of gameDirs.flatMap((dir) => OLD_SCRIPT_FILES.map((file) => join(dir, ...file)))) {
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
  /** The ready games the agent was in at the last look. */
  private agentGames = new Set<string>()
  private lending: Promise<void> = Promise.resolve()
  /** The game whose saves hold the world; only one can at a time. */
  private holder?: string
  private agent?: LanAgent
  private hostingGame?: LanGame
  private receiveTicks?: (nanos: number[], skipped: number) => void
  private lastLoadLog = 0
  private lastView?: string
  private overloaded = false
  private hadTickSpike = false
  private hasNoWindow = false

  private timer?: NodeJS.Timeout
  private resolveExited!: () => void
  private lastGameLookup = Date.now()
  private adding: Promise<void> = Promise.resolve()
  private isAdding = false

  private constructor(
    private readonly worldDir: string,
    private readonly onWorldListed: LanLaunch['onWorldListed'],
    private readonly gameDirs: string[],
    onEvent: EventListener,
    private readonly options: ServerOptions | undefined,
    private readonly findOpenGames?: (reachedDirs?: string[]) => Promise<string[]>
  ) {
    this.listeners.add(onEvent)
    this.exited = new Promise((resolve) => (this.resolveExited = resolve))
  }

  static async prepare(launch: LanLaunch, onEvent: EventListener): Promise<LanWorld> {
    const { worldDir, isOnlineMode, options } = launch
    // Every game was left out for holding the mods it had before this run.
    if (launch.gameDirs.length === 0) throw new Error(OUTDATED_GAME_MESSAGE)
    const levelName = await levelNameOf(worldDir)
    if (!levelName) throw new Error(MISSING_WORLD_MESSAGE)
    const config = ['config', levelName, isOnlineMode, options?.difficulty ?? '', options?.isPvpAllowed ?? '', MINECRAFT_PORT].join('\t')
    const world = new LanWorld(worldDir, launch.onWorldListed, [...launch.gameDirs], onEvent, options, launch.findOpenGames)
    try {
      world.agent = await launch.startAgent(config, (line, game) => world.hear(line, game))
      const installing = world.install()
      await (launch.signal ? untilAborted(launch.signal, installing) : installing)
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

  observeTicks(seconds: number, receive: (nanos: number[], skipped: number) => void): () => void {
    this.hostingGame?.send('measure-ticks ' + seconds)
    this.receiveTicks = receive
    return () => {
      if (this.receiveTicks === receive) this.receiveTicks = undefined
    }
  }

  get diagnosticPid(): number | undefined {
    return this.isOpened && !this.isEnded ? this.hostingGame?.pid : undefined
  }

  get isListed(): boolean {
    return this.holder !== undefined
  }

  get isGameHidden(): boolean {
    return this.hasNoWindow
  }

  get isOverloaded(): boolean {
    return this.overloaded
  }

  sendCommand(line: string): void {
    if (this.hostingGame) this.hostingGame.send(line)
    else this.agent?.send(line, this.holder)
  }

  /** An open world is closed by the game itself; one never opened just stops being waited for. */
  async stop(): Promise<void> {
    // Asked again while it stays open: a game still loading the world has not read the first one.
    for (let attempt = 0; attempt < STOP_ATTEMPTS && !this.isEnded && (await isWorldOpen(this.worldDir)); attempt++) {
      // Opened a moment ago, before a look saw it: what was played has to be copied and sent.
      this.isOpened = true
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
    await removeLanFiles(this.gameDirs)
    for (const dir of this.gameDirs) await this.tryPrepareGame(dir)
    if (this.readyDirs.size === 0) throw new Error(NO_GAME_READY_MESSAGE)
    // A game already open gets the world before the player is told to open it.
    await this.agent?.attachOpenGames().catch((error: unknown) => console.warn('Jogos abertos não conferidos', error))
    await this.lend()
    if (!this.isEnded) this.schedulePoll()
  }

  /** Not awaited: loading into a game takes a moment, and the log and the world are watched meanwhile. */
  private attachOpenGames(): void {
    this.agent?.attachOpenGames().catch((error: unknown) => console.warn('Jogos abertos não conferidos', error))
  }

  private hear(line: string, game?: LanGame): void {
    const [word] = line.split('\t')
    if (this.isEnded) return
    if (word === 'game') return this.lendLater()
    if (this.hostingGame && game !== this.hostingGame) return
    if (game && this.holder && !game.folders.includes(folderKey(this.holder))) return
    if (word === 'ticks' && this.hostingGame && this.receiveTicks) {
      const [skipped, ...nanos] = line.split('\t').slice(1).map(Number)
      if (Number.isSafeInteger(skipped) && skipped >= 0) this.receiveTicks(nanos, skipped)
      return
    }
    if (word === 'stall' && this.hostingGame) {
      console.warn('LAN: fila do servidor atrasada', line.split('\t')[1])
      return
    }
    if (word === 'load' && this.hostingGame) {
      const [, tick, queue, busy, view, simulation, peak, spike, collection, processors, parallelism, active, cpu] = line.split('\t')
      const overloaded = busy === 'true'
      const hasTickSpike = spike === 'true'
      const logPressure = (hasTickSpike && !this.hadTickSpike) || Number(collection) >= GC_LOG_THRESHOLD_MS
      if (view !== this.lastView || logPressure || overloaded !== this.overloaded || Date.now() - this.lastLoadLog >= LOAD_LOG_INTERVAL_MS) {
        const peakLabel = Number(peak) >= 0 ? `, pico recente ${peak} ms` : ''
        const gcLabel = Number(collection) >= 0 ? `, GC no intervalo ${collection} ms` : ''
        const cpuLabel = Number(cpu) >= 0 ? `, CPU ${cpu}%` : ''
        const coresLabel = Number(processors) > 0 ? `, processadores lógicos ${processors}` : ''
        const workersLabel = Number(parallelism) > 0 ? `, workers ativos/alvo ${active}/${parallelism}` : ''
        console.log(`LAN: tick médio ${tick} ms${peakLabel}${gcLabel}${cpuLabel}${coresLabel}${workersLabel}, fila ${queue} ms, RAM livre ${freeMemoryMb()} MB, visão ${view}, simulação ${simulation}, sobrecarga ${overloaded ? 'sim' : 'não'}`)
        this.lastLoadLog = Date.now()
        this.lastView = view
      }
      this.overloaded = overloaded
      this.hadTickSpike = hasTickSpike
      return
    }
    if (word === 'failed') console.warn('A LAN não abriu no jogo', line)
    if (word === 'hidden' || word === 'shown') this.hasNoWindow = word === 'hidden'
    const kind = EVENT_OF_WORD[word]
    if (kind) this.deliver({ kind }, this.holder ?? '', game).catch((error: unknown) => console.warn('Aviso do jogo não tratado', error))
  }

  private async deliver(event: ServerLogEvent, gameDir: string, game?: LanGame): Promise<void> {
    if (this.isEnded || (this.holder && folderKey(gameDir) !== folderKey(this.holder))) return
    if (event.kind === 'tick-delay' && !this.hostingGame) return
    if (event.kind === 'ready') {
      // A second launcher can open a copy with the same level name.
      const isOpen = await isWorldOpen(this.worldDir)
      if (this.isEnded || this.hostingGame || (this.holder && this.holder !== gameDir)) return
      if (!isOpen) {
        if (game) game.send('wrong-world')
        else this.sendCommand('wrong-world')
        return
      }
      this.hostingGame = game
      this.isOpened = true
      const { viewDistance, simulationDistance } = chunkDistances(this.options)
      console.log('LAN: ajustes do servidor', { viewDistance, simulationDistance, adaptive: this.options?.isLanSimulationAdaptive === true, prefetch: this.options?.isLanTerrainPrefetchEnabled === true })
      this.sendCommand(`distances ${viewDistance} ${simulationDistance}`)
      if (this.options?.isLanSimulationAdaptive === true && simulationDistance > MIN_CHUNK_DISTANCE) {
        this.sendCommand(`adaptive-simulation ${MIN_CHUNK_DISTANCE} ${simulationDistance}`)
      }
      if (this.options?.isLanTerrainPrefetchEnabled === true) this.sendCommand(`prefetch-terrain ${viewDistance}`)
    }
    for (const listener of [...this.listeners]) listener(event, gameDir)
  }

  /**
   * The world only goes to a game the agent is in: opened without it, the host would play under the account's
   * identity, with another character. The game it reached last gets it; with none told apart, the one played last.
   */
  private async lendWorld(): Promise<void> {
    if (this.isEnded || this.isOpened || !this.agent || (await isWorldOpen(this.worldDir))) return
    const connected = this.agent.connectedGames()
    const candidates = this.gameDirs.filter((dir) => this.readyDirs.has(dir.toLowerCase()) && connected.has(folderKey(dir)))
    const arrived = candidates.filter((dir) => !this.agentGames.has(dir.toLowerCase()))
    const isHolderThere = candidates.some((dir) => dir.toLowerCase() === this.holder?.toLowerCase())
    const target = (await findLastPlayedGame(arrived)) ?? (isHolderThere ? this.holder : await findLastPlayedGame(candidates))
    const isMoving = target !== this.holder
    if (target && isMoving) {
      this.offerWorld('')
      if (!(await bringWorldTo(this.worldDir, target))) return
      this.holder = target
      this.onWorldListed?.()
      console.log('Mundo em LAN na lista de', target)
    }
    // Told again to a game that came back.
    if (target && (isMoving || arrived.length > 0)) this.offerWorld(await placeNameOf(this.worldDir))
    // Only after the move, so one that failed is tried again.
    this.agentGames = new Set(candidates.map((dir) => dir.toLowerCase()))
  }

  /** The folder the game opens from its multiplayer list; none takes the world out of it. */
  private offerWorld(folder: string): void {
    if (this.holder) this.agent?.send(`offer\t${folder}`, this.holder)
  }

  /** One move at a time. */
  private lend(): Promise<void> {
    const lent = this.lending.then(() => this.lendWorld())
    this.lending = lent.catch((error: unknown) => console.warn('Mundo não passado ao jogo', error))
    return lent
  }

  /** A move that failed was reported above and is tried again at the next look. */
  private lendLater(): void {
    this.lend().catch(() => undefined)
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

  /** Where the game's log stands, so who comes and goes is followed from here on. */
  private async prepareGame(dir: string): Promise<void> {
    await removeLanFiles([dir])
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
    const running = await this.findOpenGames([...(this.agent?.connectedGames() ?? [])])
    const known = new Set([...this.readyDirs].map(folderKey))
    const unknown = running.filter((dir) => !known.has(folderKey(dir)))
    for (const dir of unknown) {
      if (this.isEnded) return
      if (!this.gameDirs.includes(dir)) this.gameDirs.push(dir)
      await this.tryPrepareGame(dir)
    }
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
    // Not while playing: listing the games costs some CPU.
    if (!this.isOpened) {
      this.attachOpenGames()
      this.lendLater()
    }
    const isOpen = await isWorldOpen(this.worldDir)
    for (const tail of this.tails) {
      if (this.hostingGame && this.holder && folderKey(tail.gameDir) !== folderKey(this.holder)) continue
      for (const { event, gameDir } of await tail.read()) await this.deliver(event, gameDir)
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
      await this.lending
      this.agent?.close()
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
}
