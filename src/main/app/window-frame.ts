import { ipcMain, screen, type BrowserWindow, type Rectangle } from 'electron'
import type { WindowResizeEdge, WindowState } from '../../shared/contract'
import { IpcChannel } from '../../shared/ipc-channels'
import { MINIMUM_WINDOW_SIZE, type WindowPlacement } from './window-placement'
import { resizedBounds } from './window-resize'

const RESIZE_INTERVAL_MS = 16

const isSameBounds = (first: Rectangle, second: Rectangle): boolean =>
  first.x === second.x && first.y === second.y && first.width === second.width && first.height === second.height

/** The window has no native frame, so minimize, maximize, close and edge resizing come from the app. */
export function registerWindowFrame(window: BrowserWindow, startsMaximized: boolean, publishState: (state: WindowState) => void): () => WindowPlacement {
  let restoreBounds: Rectangle | undefined
  let resizeTimer: NodeJS.Timeout | undefined

  const setRestoreBounds = (bounds: Rectangle | undefined): void => {
    restoreBounds = bounds
    publishState({ isMaximized: bounds !== undefined })
  }

  const toggleMaximize = (): void => {
    if (restoreBounds) {
      const bounds = restoreBounds
      setRestoreBounds(undefined)
      return window.setBounds(bounds)
    }
    const bounds = window.getBounds()
    setRestoreBounds(bounds)
    window.setBounds(screen.getDisplayMatching(bounds).workArea)
  }

  const stopResize = (): void => {
    clearInterval(resizeTimer)
    resizeTimer = undefined
  }

  const startResize = (edge: WindowResizeEdge): void => {
    stopResize()
    const startBounds = window.getBounds()
    const startCursor = screen.getCursorScreenPoint()
    resizeTimer = setInterval(() => {
      const cursor = screen.getCursorScreenPoint()
      window.setBounds(resizedBounds(startBounds, edge, cursor.x - startCursor.x, cursor.y - startCursor.y, MINIMUM_WINDOW_SIZE))
    }, RESIZE_INTERVAL_MS)
  }

  ipcMain.handle(IpcChannel.minimizeWindow, () => window.minimize())
  ipcMain.handle(IpcChannel.toggleMaximizeWindow, toggleMaximize)
  ipcMain.handle(IpcChannel.closeWindow, () => window.close())
  ipcMain.handle(IpcChannel.startWindowResize, (_event, edge: WindowResizeEdge) => startResize(edge))
  ipcMain.handle(IpcChannel.stopWindowResize, stopResize)

  if (startsMaximized) toggleMaximize()

  // Dragging a maximized window by its title bar moves it off the work area, so it is no longer maximized.
  window.on('move', () => {
    if (restoreBounds && !isSameBounds(window.getBounds(), screen.getDisplayMatching(window.getBounds()).workArea)) {
      setRestoreBounds(undefined)
    }
  })
  window.on('blur', stopResize)
  window.on('closed', stopResize)
  return () => {
    const { width, height } = restoreBounds ?? window.getNormalBounds()
    return { width, height, isMaximized: restoreBounds !== undefined }
  }
}
