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
  const controller = registerMineServerIpc(() => mainWindow)

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    mainWindow = createMainWindow()
    guardCloseWhileHosting(mainWindow, () => controller.isActive, () => controller.stop())
  })

  app.on('window-all-closed', () => app.quit())
}
