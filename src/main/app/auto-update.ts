import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../../shared/contract'
import { NO_UPDATE_STATE } from '../../shared/initial-states'

const CHECK_INTERVAL_MS = 4 * 60 * 60_000
const CHECK_FAILED_MESSAGE = 'Não deu para buscar agora'

export interface AutoUpdateDeps {
  publish(state: UpdateState): void
  isHosting(): boolean
}

export class AutoUpdate {
  private state: UpdateState = NO_UPDATE_STATE

  constructor(private readonly deps: AutoUpdateDeps) {}

  start(): void {
    this.deps.publish(this.state)
    if (!app.isPackaged) return
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (update) => this.setState({ phase: 'downloading', version: update.version }))
    autoUpdater.on('update-downloaded', (update) => this.setState({ phase: 'ready', version: update.version }))
    autoUpdater.on('error', (error) => {
      console.error('Falha na atualização', error)
      if (this.state.phase === 'downloading') this.setState(NO_UPDATE_STATE)
    })
    this.check()
    setInterval(() => this.check(), CHECK_INTERVAL_MS)
  }

  /** Ignored while hosting: quitting now would cut the world upload. */
  install(): void {
    if (this.state.phase !== 'ready' || this.deps.isHosting()) return
    autoUpdater.quitAndInstall()
  }

  /** True when a newer version exists; it downloads by itself and shows as ready. A dev build never updates. */
  async checkNow(): Promise<boolean> {
    if (!app.isPackaged || this.state.phase === 'ready') return this.state.phase === 'ready'
    try {
      const result = await autoUpdater.checkForUpdates()
      return result?.isUpdateAvailable === true
    } catch (error) {
      // The updater's own message is a page of HTTP headers; the 'error' listener already logs it.
      throw new Error(CHECK_FAILED_MESSAGE, { cause: error })
    }
  }

  private check(): void {
    if (this.state.phase === 'ready') return
    autoUpdater.checkForUpdates().catch((error) => console.error('Falha ao buscar atualização', error))
  }

  private setState(state: UpdateState): void {
    this.state = state
    this.deps.publish(state)
  }
}
