import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../../shared/contract'
import { NO_UPDATE_STATE } from '../../shared/initial-states'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'

const CHECK_INTERVAL_MS = 5 * 60_000
// Switching windows back and forth must not turn into a request each time.
const FOCUS_CHECK_GAP_MS = 30_000
// This soon after opening nobody is in the middle of anything yet, even with the window on screen.
const STARTUP_INSTALL_MS = 3 * 60_000
const CHECK_FAILED_MESSAGE = 'Não deu para buscar agora'
const IN_USE_MESSAGE = 'Feche o jogo antes'

export interface AutoUpdateDeps {
  prepareCache(): Promise<void>
  publish(state: UpdateState): void
  isHosting(): boolean
  /** Something the player asked for is still going on, which a restart would throw away. */
  isAppBusy(): boolean
  /** Neither hidden nor minimized: the player may be in the middle of a screen. */
  isWindowOnScreen(): boolean
  isGameRunning(): Promise<boolean>
  /** Undoes what only holds while the app is open, which quitting for the update would leave behind. */
  beforeRestart(): Promise<void>
  /** Remembers the last version installed by itself. */
  autoInstallMarkPath: string
}

export class AutoUpdate {
  private state: UpdateState = NO_UPDATE_STATE
  private startedAt = 0
  private checkedAt = 0
  private cacheReady?: Promise<void>

  constructor(private readonly deps: AutoUpdateDeps) {}

  /** Downloading or waiting to install: its cache is in use. */
  get isWorking(): boolean {
    return this.state.phase !== 'none'
  }

  start(): void {
    this.deps.publish(this.state)
    if (!app.isPackaged) return
    this.startedAt = Date.now()
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (update) => this.setState({ phase: 'downloading', version: update.version }))
    autoUpdater.on('update-downloaded', (update) => {
      this.setState({ phase: 'ready', version: update.version })
      this.tryInstalling()
    })
    autoUpdater.on('error', (error) => {
      console.error('Falha na atualização', error)
      if (this.state.phase === 'downloading') this.setState(NO_UPDATE_STATE)
    })
    this.check()
    setInterval(() => this.check(), CHECK_INTERVAL_MS)
  }

  /** Whoever comes back to the app sees a new version without waiting for the next round. */
  checkOnFocus(): void {
    if (!app.isPackaged || Date.now() - this.checkedAt < FOCUS_CHECK_GAP_MS) return
    this.check()
  }

  /** Refused while hosting: quitting now would cut the world upload, or a friend's way in. */
  install(): void {
    if (this.state.phase !== 'ready') return
    if (this.deps.isHosting()) throw new Error(IN_USE_MESSAGE)
    this.deps
      .beforeRestart()
      .catch((error: unknown) => console.warn('Fechamento antes de atualizar incompleto', error))
      .finally(() => autoUpdater.quitAndInstall(true, true))
  }

  private tryInstalling(): void {
    this.installWhenIdle().catch((error: unknown) => console.warn('Atualização não instalada sozinha', error))
  }

  /** Once per version: an install that fails would otherwise restart the app over and over. */
  private async installWhenIdle(): Promise<void> {
    const { phase, version } = this.state
    if (phase !== 'ready' || !version || !this.canRestartNow()) return
    // Restarting puts the window back in front, over whatever is being played. The lookup takes seconds, so the rest is asked again.
    if ((await this.deps.isGameRunning()) || !this.canRestartNow()) return
    const { autoInstallMarkPath } = this.deps
    if ((await readFileIfExists(autoInstallMarkPath))?.toString('utf8') === version) return
    await writeFileAtomic(autoInstallMarkPath, Buffer.from(version))
    this.install()
  }

  private canRestartNow(): boolean {
    const isStartingUp = Date.now() - this.startedAt <= STARTUP_INSTALL_MS
    return !this.deps.isHosting() && !this.deps.isAppBusy() && (isStartingUp || !this.deps.isWindowOnScreen())
  }

  /** True when a newer version exists; it downloads by itself and shows as ready. A dev build never updates. */
  async checkNow(): Promise<boolean> {
    if (!app.isPackaged || this.state.phase === 'ready') return this.state.phase === 'ready'
    try {
      const result = await this.checkForUpdates()
      return result?.isUpdateAvailable === true
    } catch (error) {
      // The updater's own message is a page of HTTP headers; the 'error' listener already logs it.
      throw new Error(CHECK_FAILED_MESSAGE, { cause: error })
    }
  }

  private async checkForUpdates() {
    this.cacheReady ??= this.deps.prepareCache().catch((error) => console.warn('Instalador anterior mantido', error))
    await this.cacheReady
    return autoUpdater.checkForUpdates()
  }

  private check(): void {
    if (this.state.phase === 'ready') return this.tryInstalling()
    if (this.state.phase !== 'none') return
    this.checkedAt = Date.now()
    this.checkForUpdates().catch((error) => console.error('Falha ao buscar atualização', error))
  }

  private setState(state: UpdateState): void {
    this.state = state
    this.deps.publish(state)
  }
}
