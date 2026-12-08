import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../shared/contract'

const CHECK_INTERVAL_MS = 4 * 60 * 60_000
const UPDATE_BLOCKED_MESSAGE = 'Pare o servidor antes de atualizar'

export class AutoUpdate {
  private state: UpdateState = { phase: 'none' }

  constructor(
    private readonly publish: (state: UpdateState) => void,
    private readonly isHosting: () => boolean
  ) {}

  start(): void {
    if (!app.isPackaged) return
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-available', (info) => this.setState({ phase: 'downloading', version: info.version }))
    autoUpdater.on('update-downloaded', (info) => this.setState({ phase: 'ready', version: info.version }))
    autoUpdater.on('error', (error) => console.error('Falha na atualização', error))
    this.check()
    setInterval(() => this.check(), CHECK_INTERVAL_MS)
  }

  install(): void {
    if (this.state.phase !== 'ready') return
    if (this.isHosting()) throw new Error(UPDATE_BLOCKED_MESSAGE)
    autoUpdater.quitAndInstall()
  }

  private check(): void {
    if (this.state.phase === 'ready') return
    autoUpdater.checkForUpdates().catch((error) => console.error('Falha ao buscar atualização', error))
  }

  private setState(state: UpdateState): void {
    this.state = state
    this.publish(state)
  }
}
