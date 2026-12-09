import { BrowserWindow, nativeTheme, shell } from 'electron'
import { join } from 'node:path'

const WINDOW_WIDTH = 440
const WINDOW_HEIGHT = 720
const WINDOW_MIN_WIDTH = 400
const WINDOW_MIN_HEIGHT = 600
const TITLE_BAR_HEIGHT = 40
const TRANSPARENT = '#00000000'
export const APP_TITLE = 'Glub Glub Host'

const TITLE_BAR_SYMBOL_COLOR = { light: '#1d1d1f', dark: '#f5f5f7' }

function titleBarOverlay(): { color: string; symbolColor: string; height: number } {
  const theme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  return { color: TRANSPARENT, symbolColor: TITLE_BAR_SYMBOL_COLOR[theme], height: TITLE_BAR_HEIGHT }
}

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    title: APP_TITLE,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: TRANSPARENT,
    backgroundMaterial: 'mica',
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarOverlay(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  window.removeMenu()
  window.once('ready-to-show', () => window.show())

  const syncTitleBar = (): void => window.setTitleBarOverlay(titleBarOverlay())
  nativeTheme.on('updated', syncTitleBar)
  window.on('closed', () => nativeTheme.off('updated', syncTitleBar))

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) void window.loadURL(rendererUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
  return window
}
