import { isIP } from 'node:net'
import { totalmem } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import type { GroupSettings, HostingMode, HostLock, RuntimePaths, SessionPhase, SessionStatus, SyncStatus, TransferProgress, WorldRepo } from '../../shared/contract'
import { describeError, RecoverableError, recoveryOf } from '../../shared/describe-error'
import { isRecentHostStart, isUploadLock } from '../../shared/host-lock'
import { canManage, isSameRepo } from '../../shared/world-repo'
import { isAutoSwitchOn } from '../../shared/initial-states'
import { openGuestBridge, type Bridge } from '../bridge/bridge'
import { peerAddressOf } from '../bridge/peer-address'
import { untilAborted } from '../storage/until-aborted'
import type { GroupStorage } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readGroupSettings } from '../group/group-settings'
import { readCommandAccess } from '../group/stored-command-access'
import { SETTINGS_FILE } from '../group/repo-layout'
import type { ModsRun } from '../mods/group-mods'
import { pathExists, readJsonIfExists } from '../storage/stored-file'
import { LEVEL_FILE } from '../world/world-files'
import { WorldSync } from '../sync/world-sync'
import { isWorldOpen } from '../world/world-lock'
import { AutoSync } from './auto-sync'
import { CommandGrants } from './command-grants'
import { createGroupLease, type HostLease } from './host-lease'
import type { StartLanAgent } from './lan/lan-agent'
import { LanWorld } from './lan/lan-world'
import { createWorld } from './minecraft/create-world'
import type { HostedServer } from './minecraft/hosted-server'
import { freeMemoryMb, serverMemoryMb } from './minecraft/memory-budget'
import { MinecraftServerProcess } from './minecraft/minecraft-server'
import { prepareServerFiles, readDedicatedProperties } from './minecraft/server-files'
import type { ServerFailure, ServerLogEvent } from './minecraft/server-log'
import { isOwnAddress } from './own-address'
import { timed } from './step-timing'
import { openSessionBridge } from './host-bridge'
import { screenPlayer } from './player-screening'
import { tuneDedicatedServer, tuningCommands } from './server-tuning'
import { deliverWorld, SAVING_MESSAGE, UNSENT_KEPT_MESSAGE, type SendRun } from './world-delivery'
import { RemoteHostWatch, type RemoteHostView } from './remote-host-watch'

// The owner may change it from another PC, and an unchanged file costs the storage next to nothing.
const COMMAND_ACCESS_CHECK_MS = 30_000
const SERVER_STOP_TIMEOUT_MS = 60_000
// Letting go of the lock usually takes a second. Past this it goes on alone, and the player gets the screen back.
const RELEASE_WAIT_MS = 3_000

const CANCELING_MESSAGE = 'Cancelando'
const MODS_MESSAGE = 'Baixando os mods'
const CREATING_WORLD_MESSAGE = 'Criando o mundo'
const PULLING_MESSAGE = 'Baixando o mundo'
const CHECKING_WORLD_MESSAGE = 'Comparando com a nuvem'
const JOINING_NETWORK_MESSAGE = 'Configurando o Radmin'
const WAITING_FOR_STORAGE_MESSAGE = 'Aguardando a nuvem'
const SETTINGS_MISSING_MESSAGE = 'Configuração do servidor ausente'
const LEASE_LOST_MESSAGE = 'Outro jogador assumiu o servidor'
const CRASH_MESSAGE = 'O servidor fechou sozinho'
const WORLD_OPEN_MESSAGE = 'Feche o mundo no Minecraft antes'
const FAILURE_MESSAGES: Record<ServerFailure, string> = {
  'port-in-use': 'A porta do servidor está em uso',
  'out-of-memory': 'Memória insuficiente para o servidor',
  'boot-failed': 'O servidor não conseguiu abrir'
}
const OPENING_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting']
const STOP_REQUESTED = new Error('Parado')

/** Also one that cannot be read, which must never be taken for none and written over. */
const hasWorldIn = (worldDir: string): Promise<boolean> => pathExists(join(worldDir, LEVEL_FILE))

const enterWorldMessage = (repo: WorldRepo): string => `Abra Multijogador › ${repo.name}`
const waitingGameMessage = (isModded: boolean): string => (isModded ? 'Abra o Minecraft com os mods do servidor' : 'Abra o Minecraft no perfil do servidor')
const LAN_UNSUPPORTED_MESSAGE = 'Nesta versão, use Ligar Servidor'
const KICKED_MESSAGE = 'Você foi expulso'
const LAN_FAILED_MESSAGE = 'A LAN falhou, use Ligar Servidor'
const waitingForUploadMessage = (playerName: string): string => `Aguardando ${playerName} enviar o mundo`
const conflictCopyMessage = (folder: string): string => `Sua versão ficou em "${folder}"`

export interface PlaySessionDeps {
  repo: WorldRepo
  credentials: StorageCredentials
  login: string
  playerName: string
  serverDir: string
  resolveWorldDir(): Promise<string>
  readBackupLimit(): Promise<number>
  /** Chosen for a dedicated server on this PC. */
  readServerMemoryMb?(): Promise<number | undefined>
  readBackupsDir?(): Promise<string>
  readSyncIntervalMs(): Promise<number>
  isAutoSyncEnabled(): Promise<boolean>
  publishStatus(status: SessionStatus): void
  publishSyncStatus(status: SyncStatus): void
  loginAtAddress(address: string): string | undefined
  readLoginsInGame(): string[]
  shareLoginsInGame(read: () => string[]): void
  waitForRadminIp(signal: AbortSignal): Promise<string>
  joinRadminNetwork(signal: AbortSignal): Promise<void>
  prepareMods(run: ModsRun): Promise<void>
  closeMods?(): void
  findMissingMods(playerName: string, runDir: string): Promise<string[]>
  /** The game name each member of the group published. */
  readMembers(): Promise<{ login: string; nick: string }[]>
  /** True when the server had the relay mod, which is then left out. */
  removeRelayMod(): Promise<boolean>
  /** Game folders holding the group's mods, known once the mods were prepared. */
  readGameDirs(): string[]
  findOpenGames?(reachedDirs?: string[]): Promise<string[]>
  startLanAgent: StartLanAgent
  readGameNames(settings: GroupSettings, signal: AbortSignal): Promise<string | undefined>
  ensureRuntime(
    settings: GroupSettings,
    serverDir: string,
    onProgress: (progress: TransferProgress | undefined, message: string) => void,
    signal: AbortSignal
  ): Promise<RuntimePaths>
  ensureFirewallRules(): Promise<void>
  /** Keeps what each member played under an earlier nick. */
  carryPlayerData(): Promise<void>
  killOrphanServer(): Promise<void>
  /** True when the crash since `since` named mods that were then left out. */
  rejectCrashingMods(since: number): Promise<boolean>
}

type StatusFields = Pick<SessionStatus, 'message' | 'progress' | 'recovery' | 'isHostStatusUnavailable' | 'isBackingUp' | 'isWaitingForPlayer'>

interface PreparingRun {
  abort: AbortController
  done: Promise<void>
}

interface HostingRun {
  server: HostedServer
  bridge: Promise<Bridge | undefined>
  /** Absent when the host's game serves the world. */
  runtime?: RuntimePaths
  isPortRetry: boolean
  startedAt: number
  /** The world already had something to send before this server. */
  wasWorldOwed: boolean
  finished?: Promise<void>
  isStopRequested: boolean
  isLeaseLost: boolean
}

/** One group's play loop: claim the lock, sync the world, run the server and send the world back. */
export class PlaySession {
  private hasLooked = false
  private readonly storage: GroupStorage
  private isAnsweringClose = false
  /** Who closed the server from another PC, to be told once it is down. */
  private closedBy?: string
  /** When the hosting this PC asked to close began, which tells it from a later one. */
  private closeAsked?: string
  private readonly lease: HostLease
  private readonly worldSync: WorldSync
  private readonly watch: RemoteHostWatch
  private readonly autoSync: AutoSync
  private readonly players = new Set<string>()
  private readonly commandGrants: CommandGrants
  private readonly addressByPlayer = new Map<string, string>()
  private phase: SessionPhase = 'idle'
  private mode: HostingMode = 'server'
  /** The group's choice, read each time the server opens. */
  private isAutoSwitching = true
  /** What the group turned on for the dedicated server being opened. */
  private dedicatedTuning: string[] = []
  private readDedicatedNames: () => Promise<string | undefined> = async () => undefined
  private remote?: RemoteHostView
  private preparing?: PreparingRun
  private hosting?: HostingRun
  private sending?: SendRun
  private releasing: Promise<void> = Promise.resolve()

  constructor(private readonly deps: PlaySessionDeps) {
    const storage = (this.storage = openGroupStorage(deps.repo, deps.credentials))
    this.lease = createGroupLease(storage, deps.login)
    this.commandGrants = new CommandGrants({
      hostLogin: deps.login,
      readAccesses: () => readCommandAccess(this.storage),
      readMembers: deps.readMembers,
      sendCommand: (line) => this.hosting?.server.sendCommand(line)
    })
    this.worldSync = new WorldSync({
      storage,
      serverDir: deps.serverDir,
      resolveWorldDir: deps.resolveWorldDir,
      readBackupLimit: deps.readBackupLimit,
      readBackupsDir: deps.readBackupsDir,
      playerName: deps.playerName,
      listener: {
        onProgress: (progress) => (this.isWorking ? this.showTransfer({ progress }) : this.autoSync.showProgress(progress)),
        onRateLimitWait: () => this.showTransfer({ message: WAITING_FOR_STORAGE_MESSAGE })
      }
    })
    this.watch = new RemoteHostWatch({
      lease: this.lease,
      onChange: (view) => this.showRemote(view),
      onLookupFailure: () => {
        if (!this.hasLooked && !this.isWorking) this.publish('idle', { isHostStatusUnavailable: true })
      },
      openBridge: (paths, direct) => openGuestBridge(paths, undefined, direct)
    })
    this.autoSync = new AutoSync({
      worldSync: this.worldSync,
      lease: this.lease,
      playerName: deps.playerName,
      isWorldOpen: async () => isWorldOpen(await deps.resolveWorldDir()),
      isEnabled: deps.isAutoSyncEnabled,
      readCheckIntervalMs: deps.readSyncIntervalMs,
      publish: deps.publishSyncStatus,
      prepare: (signal) =>
        deps.prepareMods({ isRequested: false, onProgress: (progress) => this.autoSync.showDownload(progress), signal })
    })
  }

  /** Also true while the world syncs in the background. */
  get isBusy(): boolean {
    return this.isWorking || this.autoSync.isTransferring
  }

  private get isWorking(): boolean {
    return Boolean(this.preparing || this.hosting || this.sending)
  }

  open(): void {
    this.deps.shareLoginsInGame(() => this.hostedLogins())
    this.watch.start()
    this.autoSync.start()
  }

  /** This PC's game is playing on another host through the app. */
  get isCarryingGame(): boolean {
    return this.watch.isCarryingGame
  }

  close(): void {
    this.deps.closeMods?.()
    this.deps.shareLoginsInGame(() => [])
    this.watch.dispose()
    this.autoSync.stop()
  }

  wakeSync(): void {
    this.autoSync.wake()
  }

  /** Quitting: the background pass lets go of the lock before the app exits. */
  async shutdown(): Promise<void> {
    await this.stop()
    await this.autoSync.suspend()
    await this.releasing
  }

  /** A cancelled upload stays owed and resumes after a pause; a cancelled download is simply taken again later. */
  async cancelTransfer(): Promise<void> {
    if (this.preparing) return this.stop()
    await this.autoSync.cancel()
    this.sending?.abort.abort(new RecoverableError(UNSENT_KEPT_MESSAGE, 'retry'))
  }

  /** Without a mode, as when trying again, the last one is kept. */
  async play(mode: HostingMode = this.mode): Promise<void> {
    if (this.sending) return this.sending.wake.abort()
    if (this.isWorking) return
    this.mode = mode
    this.closedBy = undefined
    this.watch.stop()
    this.publish('checking')
    const abort = new AbortController()
    const done = this.autoSync
      .suspend()
      .then(() => this.prepareAndHost(abort.signal))
      .catch((error: unknown) => this.afterFailedStart(error, abort.signal))
      .catch((error: unknown) => this.fail(error))
    this.preparing = { abort, done }
    await done
    this.preparing = undefined
    if (!this.isWorking) this.autoSync.resume()
  }

  get gameDirs(): string[] {
    return this.deps.readGameDirs()
  }

  get diagnosticSources() {
    const run = this.hosting
    return { bridge: run?.bridge, server: run?.server }
  }

  get diagnosticPid(): number | undefined {
    const run = this.hosting
    if (!run || run.isStopRequested || run.isLeaseLost) return undefined
    return run.server.diagnosticPid
  }

  returnToGame(): void {
    this.hosting?.server.sendCommand('show')
  }

  /** Resolves once the server is down and the first upload attempt is over; failed uploads keep retrying. */
  async stop(): Promise<void> {
    await this.closeServer()
    const sending = this.sending
    if (!sending) return
    sending.isStopRequested = true
    sending.wake.abort()
    await sending.attempt
  }

  async closeRemoteServer(repo: WorldRepo, host: Pick<HostLock, 'login' | 'startedAt'>): Promise<void> {
    if (!isSameRepo(repo, this.deps.repo) || this.phase !== 'remote-host' || !host.startedAt ||
        this.remote?.lock.login !== host.login || this.remote.lock.startedAt !== host.startedAt) throw new Error('A sessão mudou')
    await this.lease.requestClose(host)
    this.closeAsked = host.startedAt
    // Shown as closing at once, without waiting for the next look.
    if (this.phase === 'remote-host' && this.remote) this.enterRemote(this.remote)
  }

  /** A request from another PC: the upload that follows goes on retrying, as nobody here asked to give up. */
  private async onCloseRequest(login: string): Promise<void> {
    if (this.isAnsweringClose || !(this.preparing || this.hosting)) return
    this.isAnsweringClose = true
    try {
      // Read now: operators change while the server is open.
      const settings = await readGroupSettings(this.storage)
      if (!canManage({ ...this.deps.repo, operators: settings?.operators }, login)) return
      this.closedBy = login
      await this.closeServer()
    } catch (error) {
      console.warn('Pedido de fechar não atendido', error)
    } finally {
      this.isAnsweringClose = false
    }
  }

  private async closeServer(): Promise<void> {
    if (this.preparing) {
      this.preparing.abort.abort(STOP_REQUESTED)
      this.publish('stopping', { message: CANCELING_MESSAGE })
      await this.preparing.done
    }
    for (let hosting = this.hosting; hosting; hosting = this.hosting) {
      hosting.isStopRequested = true
      if (this.phase !== 'saving') this.publish('stopping')
      await timed('parar o Java', () => hosting.server.stop(SERVER_STOP_TIMEOUT_MS))
      await hosting.finished
    }
  }

  killServer(): void {
    this.hosting?.server.kill()
  }

  private async prepareAndHost(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    await timed('parar servidor antigo', () => this.deps.killOrphanServer())
    const radminIp = await this.prepareModsAndNetwork(signal)
    if (await isWorldOpen(await this.deps.resolveWorldDir())) throw new Error(WORLD_OPEN_MESSAGE)
    const hasUnsentWorld = await this.worldSync.hasUnsentChanges()
    signal.throwIfAborted()
    const claim = await timed('pegar a trava', () => this.lease.claim({ playerName: this.deps.playerName, radminIp, hasUnsentWorld, acceptsClose: true }))
    if (claim.kind === 'taken') {
      return this.enterRemote({ lock: claim.lock, players: [], isReachable: false, isStarting: isRecentHostStart(claim.lock) })
    }
    this.lease.startHeartbeat(() => this.onLeaseLost(), (login) => void this.onCloseRequest(login))
    await this.watch.release()
    signal.throwIfAborted()
    await timed('atualizar o mundo', () => this.bringWorldUpToDate(signal))
    const settings = await readJsonIfExists<GroupSettings>(join(this.deps.serverDir, SETTINGS_FILE))
    if (!settings) throw new Error(SETTINGS_MISSING_MESSAGE)
    this.isAutoSwitching = isAutoSwitchOn(settings.serverOptions)
    await this.commandGrants.load()
    signal.throwIfAborted()
    if (this.mode === 'lan') return this.startLanWorld(settings, signal)
    this.dedicatedTuning = tuningCommands(settings.serverOptions)
    this.readDedicatedNames = () => this.deps.readGameNames(settings, new AbortController().signal)
    const runtime = await this.prepareRuntime(settings, signal)
    // A failure here must not keep the server from opening; it is tried again next time.
    if (settings.isOnlineMode === false) await this.deps.carryPlayerData().catch((error: unknown) => console.warn('Inventário do nick antigo não movido', error))
    await timed('regras do firewall', () => untilAborted(signal, this.deps.ensureFirewallRules()))
    signal.throwIfAborted()
    await this.startServer(runtime)
  }

  private async prepareRuntime(settings: GroupSettings, signal: AbortSignal): Promise<RuntimePaths> {
    const runtime = await timed('Java, Forge e mods do servidor', () =>
      this.deps.ensureRuntime(
        settings,
        this.deps.serverDir,
        (progress, message) => this.publish(progress ? 'downloading' : 'starting', { progress, message }),
        signal
      )
    )
    await prepareServerFiles(this.deps.serverDir, await this.deps.resolveWorldDir(), settings)
    return runtime
  }

  /** Neither needs the other, so they share the wait. When one fails, the other stops too and is over before this is. */
  private async prepareModsAndNetwork(signal: AbortSignal): Promise<string> {
    const failure = new AbortController()
    const either = AbortSignal.any([signal, failure.signal])
    const onProgress = (progress: TransferProgress) => this.publish('downloading', { progress, message: MODS_MESSAGE })
    const prepareMods = async (): Promise<void> => {
      await timed('preparar mods', () => this.deps.prepareMods({ isRequested: true, onProgress, signal: either }))
      if (!either.aborted) this.publish('checking', { message: JOINING_NETWORK_MESSAGE })
    }
    const joinNetwork = async (): Promise<string> => {
      const radminIp = await timed('achar o Radmin', () => this.deps.waitForRadminIp(either))
      await timed('entrar na rede', () => this.deps.joinRadminNetwork(either))
      return radminIp
    }
    const [mods, network] = [prepareMods(), joinNetwork()]
    try {
      return (await Promise.all([network, mods]))[0]
    } catch (error) {
      failure.abort(error)
      await Promise.allSettled([mods, network])
      throw error
    }
  }

  private async startLanWorld(settings: GroupSettings, signal: AbortSignal): Promise<void> {
    const gameNames = await timed('nomes do jogo', () => this.deps.readGameNames(settings, signal))
    if (!gameNames) throw new Error(LAN_UNSUPPORTED_MESSAGE)
    const isOnlineMode = settings.isOnlineMode ?? true
    if (!isOnlineMode) await this.deps.carryPlayerData().catch((error: unknown) => console.warn('Inventário do nick antigo não movido', error))
    await timed('regras do firewall', () => untilAborted(signal, this.deps.ensureFirewallRules()))
    signal.throwIfAborted()
    const worldDir = await this.deps.resolveWorldDir()
    if (!(await hasWorldIn(worldDir))) await this.createMissingWorld(settings, worldDir, signal)
    const { 'max-players': playerLimit } = await readDedicatedProperties(this.deps.serverDir, settings.serverOptions)
    const server = await LanWorld.prepare(
      {
        worldDir,
        gameDirs: this.deps.readGameDirs(),
        findOpenGames: this.deps.findOpenGames,
        startAgent: this.deps.startLanAgent,
        signal,
        onWorldListed: () => {
          if (this.phase === 'starting') this.publish('starting', { message: enterWorldMessage(this.deps.repo), isWaitingForPlayer: true })
        },
        gameNames,
        isOnlineMode,
        options: settings.serverOptions,
        playerLimit,
        mayHostUseCommands: this.commandGrants.mayHostUseCommands
      },
      (event, gameDir) => this.onServerEvent(event, gameDir)
    )
    if (signal.aborted) await server.stop()
    signal.throwIfAborted()
    this.runHosted({ server, wasWorldOwed: await this.worldSync.markServerStarted() })
    this.publish('starting', { message: server.isListed ? enterWorldMessage(this.deps.repo) : waitingGameMessage(settings.mods !== undefined), isWaitingForPlayer: true })
  }

  /** The game only opens a world that exists, and a new group has none yet. */
  private async createMissingWorld(settings: GroupSettings, worldDir: string, signal: AbortSignal): Promise<void> {
    try {
      await timed('criar o mundo', () => this.createFirstWorld(settings, worldDir, signal))
    } catch (error) {
      if (!(await hasWorldIn(worldDir))) await this.worldSync.forgetServerStart()
      throw error
    }
  }

  private async createFirstWorld(settings: GroupSettings, worldDir: string, signal: AbortSignal): Promise<void> {
    const runtime = await this.prepareRuntime(settings, signal)
    this.publish('starting', { message: CREATING_WORLD_MESSAGE })
    // From here on there is a world to send, even if the app dies halfway.
    await this.worldSync.markServerStarted()
    for (;;) {
      const startedAt = Date.now()
      const memoryMb = await this.readMemoryMb()
      const { isCreated, failure, hasReachedWorld } = await createWorld({ runtime, memoryMb, serverDir: this.deps.serverDir, worldDir }, signal)
      if (isCreated) return
      // Each new try leaves at least one more mod out, so this ends.
      const mayWork = (await this.deps.rejectCrashingMods(startedAt)) || (!hasReachedWorld && (await this.deps.removeRelayMod()))
      if (!mayWork) throw new Error(failure ? FAILURE_MESSAGES[failure] : CRASH_MESSAGE)
    }
  }

  private async readMemoryMb(): Promise<number> {
    return (await this.deps.readServerMemoryMb?.()) ?? serverMemoryMb(totalmem())
  }

  /** Same rules as the background sync, then singleplayer's player moves to playerdata so the server loads it. */
  private async bringWorldUpToDate(signal: AbortSignal): Promise<void> {
    this.publish('checking', { message: CHECKING_WORLD_MESSAGE })
    const { facts } = await this.worldSync.inspect(signal)
    if (facts.isRemoteMoved || !facts.hasLocalWorld) this.publish('downloading', { message: PULLING_MESSAGE })
    const conflictCopy = await this.worldSync.reconcile(facts, signal)
    if (conflictCopy) {
      this.autoSync.noteConflictCopy(conflictCopy)
      this.publish('downloading', { message: conflictCopyMessage(conflictCopy) })
    }
    await this.worldSync.detachSingleplayerPlayer()
  }

  /** Unsent progress is never dropped: it goes up before the lock is let go. */
  private async afterFailedStart(error: unknown, signal: AbortSignal): Promise<void> {
    const cause = signal.aborted ? signal.reason : error
    const isStopped = cause === STOP_REQUESTED
    // What a world that was never made leaves behind is nothing to send.
    const hasWorld = await hasWorldIn(await this.deps.resolveWorldDir())
    if (this.lease.isHeld && hasWorld && (await this.worldSync.hasUnsentChanges())) return this.startSending(isStopped ? undefined : cause)
    await this.letGo()
    if (isStopped) this.toIdle()
    else this.fail(cause)
  }

  private async startServer(runtime: RuntimePaths, previous?: HostingRun): Promise<void> {
    const worldDir = await this.deps.resolveWorldDir()
    const memoryMb = await this.readMemoryMb()
    const wasOwed = await this.worldSync.markServerStarted()
    const startedAt = Date.now()
    const server = new MinecraftServerProcess(
      { runtime, memoryMb, serverDir: this.deps.serverDir, worldDir },
      (event) => this.onServerEvent(event, this.deps.serverDir)
    )
    // The mark of the server that ended just before is not a debt.
    const wasWorldOwed = previous ? previous.wasWorldOwed || previous.server.hasReachedWorld : wasOwed
    this.runHosted({ server, runtime, isPortRetry: previous !== undefined, startedAt, wasWorldOwed })
    this.publish('starting')
  }

  private runHosted(launched: Pick<HostingRun, 'server' | 'wasWorldOwed'> & Partial<HostingRun>): void {
    const { server } = launched
    const run: HostingRun = {
      isPortRetry: false,
      startedAt: Date.now(),
      ...launched,
      // A spare: without it friends still join straight over Radmin.
      bridge: this.isAutoSwitching ? openSessionBridge(this.lease) : Promise.resolve(undefined),
      isStopRequested: false,
      isLeaseLost: false
    }
    run.finished = server.exited.then(() => this.onServerExit(run)).catch((error: unknown) => {
      this.leave(run)
      this.fail(error)
    })
    this.hosting = run
    const accessCheck = setInterval(() => this.refreshCommandAccess(), COMMAND_ACCESS_CHECK_MS)
    void run.finished.finally(() => clearInterval(accessCheck))
  }

  private onServerEvent(logged: ServerLogEvent, runDir: string): void {
    if (logged.kind === 'tick-delay') {
      console.warn(`Servidor atrasado ${logged.millis} ms (${logged.ticks} ticks), RAM livre ${freeMemoryMb()} MB`)
      return
    }
    // Whoever came through the bridge is told apart by the address they came from, not by localhost.
    const event = logged.kind === 'connected' ? { ...logged, address: peerAddressOf(logged.address) } : logged
    if (event.kind === 'connected') this.addressByPlayer.set(event.playerName, event.address)
    if (event.kind === 'lan-failed') this.publish('starting', { message: LAN_FAILED_MESSAGE })
    if (event.kind === 'joined') this.players.add(event.playerName)
    if (event.kind === 'left') this.players.delete(event.playerName)
    if (event.kind === 'connected') void this.welcome(event.playerName)
    if (event.kind === 'ready' && this.hosting) {
      console.log(`Abrir servidor: o servidor abriu ${Math.round((Date.now() - this.hosting.startedAt) / 1000)} s depois de começar`)
      this.tuneServer(this.hosting)
    }
    if (event.kind === 'connected') {
      void screenPlayer(event.playerName, event.address, runDir, {
        hostName: this.deps.playerName,
        findMissingMods: this.deps.findMissingMods,
        readMemberNicks: async () => (await this.deps.readMembers()).map(({ nick }) => nick),
        kick: (playerName, reason) => this.hosting?.server.sendCommand(`kick ${playerName} ${reason}`)
      })
    }
    if (event.kind === 'relayed' && this.isAutoSwitching) this.lease.announce({ relayAddress: event.address }).catch((error: unknown) => console.warn('Endereço reserva não publicado', error))
    const isShown = this.phase === 'starting' || this.phase === 'hosting'
    if (this.hosting && isShown && (event.kind === 'ready' || this.phase === 'hosting')) this.publish('hosting')
  }

  /** A failure leaves the server as it opened, without what was turned on. */
  private tuneServer({ server, runtime }: HostingRun): void {
    if (!runtime) return
    tuneDedicatedServer({ server, runtime, serverDir: this.deps.serverDir, commands: this.dedicatedTuning, readGameNames: this.readDedicatedNames, startAgent: this.deps.startLanAgent })
      .catch((error: unknown) => console.warn('Ajustes do servidor não aplicados', error))
  }

  /** Out of the game, not out of the group. */
  kick(login: string): void {
    const name = [...this.players].find((player) => !this.isHostPlayer(player) && this.loginOf(player)?.toLowerCase() === login.toLowerCase())
    if (name) this.hosting?.server.sendCommand(`kick ${name} ${KICKED_MESSAGE}`)
  }

  /** Applied to who is playing now; the others get theirs on the way in. */
  refreshCommandAccess(): void {
    const known = [...this.players].filter((name) => this.isKnownPlayer(name))
    void this.commandGrants.refresh(known.map((name) => ({ name, isHost: this.isHostPlayer(name) })))
  }

  private async welcome(name: string): Promise<void> {
    if (this.isKnownPlayer(name)) await this.commandGrants.welcome({ name, isHost: this.isHostPlayer(name) })
  }

  /** Only the relay has no IP: anyone may come through it, under any member's nick. */
  private isKnownPlayer(playerName: string): boolean {
    return this.isHostPlayer(playerName) || isIP(this.addressByPlayer.get(playerName) ?? '') !== 0
  }

  private isHostPlayer(playerName: string): boolean {
    const address = this.addressByPlayer.get(playerName)
    // Whoever opens their own world to LAN never connects to it, so no address is logged.
    return (this.mode === 'lan' && playerName === this.deps.playerName) || (address !== undefined && isOwnAddress(address))
  }

  private hostedLogins(): string[] {
    return [...this.players].flatMap((name) => this.loginOf(name) ?? [])
  }

  private loginOf(playerName: string): string | undefined {
    const address = this.addressByPlayer.get(playerName)
    return this.isHostPlayer(playerName) ? this.deps.login : address ? this.deps.loginAtAddress(address) : undefined
  }

  /** The run stays the current one until what follows it is decided, so a stop asked meanwhile is not lost. */
  private async onServerExit(run: HostingRun): Promise<void> {
    void run.bridge.then((bridge) => bridge?.close())
    this.players.clear()
    this.addressByPlayer.clear()
    const { server, runtime } = run
    if (runtime && this.canReopen(run) && (await this.shouldReopen(run)) && this.canReopen(run)) return this.restartServer(run, runtime)
    if (run.isLeaseLost) return this.endLostRun(run)
    const crash = run.isStopRequested || server.isClosedByPlayer ? undefined : new Error(server.failure ? FAILURE_MESSAGES[server.failure] : CRASH_MESSAGE)
    if (!server.hasReachedWorld && !run.wasWorldOwed) {
      // Only mods were loading: the world is as it was, with nothing to copy or send.
      await this.worldSync.forgetServerStart()
      await this.letGo()
      this.leave(run)
      return crash ? this.fail(crash) : this.toIdle()
    }
    this.publish('saving', { message: 'Criando backup local', isBackingUp: true })
    await this.worldSync.backup()
    if (run.isLeaseLost) return this.endLostRun(run)
    this.leave(run)
    this.startSending(crash, !server.hasReachedWorld)
    await this.sending?.attempt
  }

  private canReopen(run: HostingRun): boolean {
    return !run.isStopRequested && !run.isLeaseLost
  }

  private async shouldReopen({ server, startedAt, isPortRetry }: HostingRun): Promise<boolean> {
    if (server.failure === 'port-in-use' && !isPortRetry) return true
    // Each retry leaves at least one more mod out, so this ends.
    return (await this.deps.rejectCrashingMods(startedAt)) || (!server.hasReachedWorld && (await this.deps.removeRelayMod()))
  }

  private leave(run: HostingRun): void {
    if (this.hosting === run) this.hosting = undefined
  }

  private endLostRun(run: HostingRun): void {
    this.lease.stopHeartbeat()
    this.leave(run)
    this.fail(new RecoverableError(LEASE_LOST_MESSAGE, 'retry'))
  }

  private async restartServer(run: HostingRun, runtime: RuntimePaths): Promise<void> {
    try {
      await this.startServer(runtime, run)
    } catch (error) {
      this.leave(run)
      this.startSending(error)
    }
  }

  private startSending(afterwards?: unknown, isWorldUntouched = false): void {
    this.watch.stop()
    this.publish('saving', { message: SAVING_MESSAGE })
    const run: SendRun = {
      abort: new AbortController(),
      wake: new AbortController(),
      attempt: Promise.resolve({ kind: 'retry' }),
      isStopRequested: false,
      isWorldUntouched
    }
    this.sending = run
    void deliverWorld(run, afterwards, {
      lease: this.lease,
      worldSync: this.worldSync,
      publishSaving: (message, recovery) => this.publish('saving', { message, recovery }),
      onLeaseLost: () => this.onLeaseLost(),
      releaseLease: () => this.releaseLease(),
      end: (ended, error) => this.endSending(ended, error)
    })
  }

  private endSending(run: SendRun, error: unknown): void {
    this.lease.stopHeartbeat()
    if (this.sending === run) this.sending = undefined
    if (error === undefined) this.toIdle()
    else this.fail(error)
  }

  /** The world stays local with its unsent changes; the next pull backs it up before replacing it. */
  private onLeaseLost(): void {
    const lost = new RecoverableError(LEASE_LOST_MESSAGE, 'retry')
    this.lease.stopHeartbeat()
    this.preparing?.abort.abort(lost)
    this.sending?.abort.abort(lost)
    const hosting = this.hosting
    if (!hosting || hosting.isLeaseLost) return
    hosting.isLeaseLost = true
    void hosting.server.stop(SERVER_STOP_TIMEOUT_MS)
  }

  private async releaseLease(): Promise<void> {
    try {
      await this.lease.release()
    } catch (error) {
      console.warn('Trava não liberada, ela vence sozinha', error)
    }
  }

  /** The lock goes first; the screen only waits for it while GitHub answers. */
  private async letGo(): Promise<void> {
    this.releasing = this.releaseLease()
    await Promise.race([this.releasing, delay(RELEASE_WAIT_MS, undefined, { ref: false })])
  }

  private showTransfer(fields: StatusFields): void {
    if (this.phase === 'checking' || this.phase === 'downloading') this.publish('downloading', fields)
    else if (this.phase === 'saving') this.publish('saving', { message: SAVING_MESSAGE, ...fields })
  }

  private showRemote(view: RemoteHostView | undefined): void {
    if (this.isWorking) return
    const isFirstLook = !this.hasLooked
    this.hasLooked = true
    if (view) {
      const previous = this.remote
      const changedHost = previous?.lock.login !== view.lock.login || previous.lock.startedAt !== view.lock.startedAt
      const joined = (players: string[]) => players.some((name) => name.toLowerCase() === this.deps.playerName.toLowerCase())
      this.enterRemote(view)
      if (!isFirstLook && (changedHost || (!joined(previous?.players ?? []) && joined(view.players)))) this.autoSync.wake()
    } else if (this.phase === 'remote-host') this.toIdle()
    else if (isFirstLook && this.phase === 'idle') this.publish('idle')
  }

  private enterRemote(view: RemoteHostView): void {
    this.closedBy = undefined
    // A look already under way when this PC asked would bring the button back.
    const isAsked = view.lock.acceptsClose && view.lock.startedAt === this.closeAsked
    const lock = isAsked ? { ...view.lock, closeRequestedBy: this.deps.login } : view.lock
    this.remote = { ...view, lock }
    this.publish('remote-host', { message: isUploadLock(lock) ? waitingForUploadMessage(lock.playerName) : undefined })
    this.watch.start()
  }

  private toIdle(): void {
    this.remote = undefined
    this.publish('idle', { message: this.closedBy && `Fechado por ${this.closedBy}` })
    this.closedBy = undefined
    this.watchInBackground()
  }

  private fail(error: unknown): void {
    this.remote = undefined
    this.closedBy = undefined
    this.publish('error', { message: describeError(error), recovery: recoveryOf(error) })
    this.watchInBackground()
  }

  private watchInBackground(): void {
    this.watch.start()
    if (!this.isWorking) this.autoSync.resume()
  }

  private publish(phase: SessionPhase, fields: StatusFields = {}): void {
    // A step already under way must not bring a canceled opening back to the screen.
    if (this.preparing?.abort.signal.aborted && OPENING_PHASES.includes(phase)) return
    this.phase = phase
    const remote = phase === 'remote-host' ? this.remote : undefined
    const ownHost = phase === 'starting' || phase === 'hosting' ? this.lease.heldLock : undefined
    this.deps.publishStatus({
      phase,
      ...fields,
      host: remote?.lock ?? ownHost,
      players: remote ? remote.players : [...this.players],
      loginsInGame: remote ? this.deps.readLoginsInGame() : this.hostedLogins(),
      hostAddress: remote?.address,
      isHostReachable: remote?.isReachable,
      isHostStarting: remote?.isStarting,
      isGameHidden: phase === 'hosting' ? this.hosting?.server.isGameHidden : undefined
    })
  }
}
