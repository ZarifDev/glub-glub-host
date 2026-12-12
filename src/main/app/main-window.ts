import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'

const WINDOW_WIDTH = 920
const WINDOW_HEIGHT = 720
export const WINDOW_MIN_WIDTH = 800
export const WINDOW_MIN_HEIGHT = 600
const TRANSPARENT = '#00000000'
export const APP_TITLE = 'Glub Glub Host'

/** Frameless and transparent so the app draws its own rounded corners; resizing comes from window-frame.ts. */
export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    title: APP_TITLE,
    show: false,
    autoHideMenuBar: true,
    frame: false,
    transparent: true,
    resizable: false,
    backgroundColor: TRANSPARENT,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  window.removeMenu()
  // Kept in the app's log, so a screen that failed can be explained afterwards.
  window.webContents.on('console-message', ({ level, message }) => {
    if (level === 'error') console.error('Tela:', message)
  })
  window.once('ready-to-show', () => window.show())

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) void window.loadURL(rendererUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
  return window
}
