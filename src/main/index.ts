import { app, BrowserWindow, Menu } from 'electron'
import { createMainWindow } from './main-window'
import { registerMineServerIpc } from './mine-server-ipc'

let mainWindow: BrowserWindow | undefined
let isClosingAfterSave = false

function guardCloseWhileHosting(window: BrowserWindow, isHosting: () => boolean, stop: () => Promise<boolean>): void {
  window.on('close', (event) => {
    if (isClosingAfterSave || !isHosting()) return
    event.preventDefault()
    void stop().then((didStop) => {
      if (!didStop) return
      isClosingAfterSave = true
      window.close()
    })
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const runtime = registerMineServerIpc(() => mainWindow)

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    mainWindow = createMainWindow()
    mainWindow.webContents.on('did-finish-load', () => runtime.events.replay())
    guardCloseWhileHosting(mainWindow, () => runtime.controller.isActive, () => runtime.controller.stop())
    runtime.start().catch((error) => console.error('Falha ao iniciar', error))
  })

  app.on('window-all-closed', () => app.quit())
}
