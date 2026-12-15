import { app, Menu, Tray } from 'electron'
import { APP_TITLE } from './main-window'

const OPEN_LABEL = 'Abrir'
const STOP_AND_QUIT_LABEL = 'Parar e sair'

export interface TrayDeps {
  isHosting(): boolean
  onOpen(): void
  onStopAndQuit(): void
}

/** The app's own icon, so no image asset has to ship just for the tray. */
export async function createTray(deps: TrayDeps): Promise<Tray> {
  const tray = new Tray(await app.getFileIcon(process.execPath))
  tray.setToolTip(APP_TITLE)
  tray.on('right-click', () => tray.popUpContextMenu(
    Menu.buildFromTemplate([
      { label: OPEN_LABEL, click: deps.onOpen },
      { label: deps.isHosting() ? STOP_AND_QUIT_LABEL : 'Sair', click: deps.onStopAndQuit }
    ])
  ))
  tray.on('click', deps.onOpen)
  return tray
}
