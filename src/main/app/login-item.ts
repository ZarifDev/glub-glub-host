import { app } from 'electron'

/** Marks the launch Windows makes at sign-in: sync every group without a window, then exit. */
export const SYNC_ON_LOGIN_ARG = '--sync-on-login'

export const isLoginLaunch = (): boolean => process.argv.includes(SYNC_ON_LOGIN_ARG)

/** Only the installed app registers itself; a dev build would point Windows at electron.exe. */
export function applyLoginItem(opensAtLogin: boolean): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: opensAtLogin, args: [SYNC_ON_LOGIN_ARG] })
}
