import { app, type BrowserWindow, type Tray } from 'electron'
import { createTray } from './tray'

export interface CloseGuardDeps {
  isHosting(): boolean
  isActive(): boolean
  /** Something short is still on its way to the storage: the window closes, and only the exit waits. */
  isSaving(): boolean
  /** Automatic sync keeps working from the tray after the window closes. */
  keepsRunningInBackground(): boolean
  stop(): Promise<void>
  onHidden(): void
}

/** Closing the window while hosting or syncing only hides it; any quit stops the server and waits for the upload first. */
export function guardClose(window: BrowserWindow, deps: CloseGuardDeps): void {
  let tray: Tray | undefined
  let isQuitting = false

  const open = (): void => {
    window.show()
    window.focus()
  }

  const stopAndQuit = async (): Promise<void> => {
    if (isQuitting) return
    isQuitting = true
    await deps.stop()
    app.quit()
  }

  const showTray = async (): Promise<void> => {
    tray ??= await createTray({ isHosting: deps.isHosting, onOpen: open, onStopAndQuit: () => void stopAndQuit() })
  }

  window.on('close', (event) => {
    if (isQuitting || !(deps.isActive() || deps.keepsRunningInBackground())) return
    event.preventDefault()
    window.hide()
    deps.onHidden()
    showTray().catch((error) => console.error('Ícone da bandeja não criado', error))
  })

  app.on('before-quit', (event) => {
    if (isQuitting) return
    if (!deps.isActive() && !deps.isSaving()) {
      // A quit asked from outside the window, such as the updater's, must not be turned into hiding it.
      isQuitting = true
      return
    }
    event.preventDefault()
    void stopAndQuit()
  })
}
