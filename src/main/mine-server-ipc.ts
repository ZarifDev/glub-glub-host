import { BrowserWindow, clipboard, dialog, ipcMain } from 'electron'
import type { GroupInvite, LocalProfile } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'
import { runChecks } from './checks'
import { createGroup, verifyGroupAccess } from './group/create-group'
import { decodeInvite, encodeInvite } from './group/invite-code'
import { loadProfile, saveProfile } from './profile-store'
import { SessionController } from './session-controller'
import { openRadmin } from './setup/radmin'
import { fetchLatestRelease } from './setup/version-manifest'

type ProfileSettings = Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>

async function storeInvite(invite: GroupInvite | undefined): Promise<void> {
  await saveProfile({ ...(await loadProfile()), invite })
}

export function registerMineServerIpc(getWindow: () => BrowserWindow | undefined): SessionController {
  const controller = new SessionController((status) => {
    getWindow()?.webContents.send(IpcChannel.sessionStatus, status)
  })

  ipcMain.handle(IpcChannel.getProfile, () => loadProfile())

  ipcMain.handle(IpcChannel.saveProfile, async (_event, settings: ProfileSettings) => {
    await saveProfile({ ...(await loadProfile()), ...settings })
  })

  ipcMain.handle(IpcChannel.joinGroup, async (_event, inviteCode: string) => {
    const invite = decodeInvite(inviteCode)
    await verifyGroupAccess(invite)
    await storeInvite(invite)
  })

  ipcMain.handle(IpcChannel.createGroup, async (_event, request: Parameters<typeof createGroup>[0]) => {
    await createGroup(request)
    await storeInvite(request.invite)
    return encodeInvite(request.invite)
  })

  ipcMain.handle(IpcChannel.leaveGroup, async () => {
    if (controller.isActive) throw new Error('Pare o servidor antes de sair do grupo')
    await storeInvite(undefined)
  })

  ipcMain.handle(IpcChannel.runChecks, async () => runChecks(await loadProfile(), controller.currentStatus))

  ipcMain.handle(IpcChannel.play, async () => controller.start(await loadProfile()))
  ipcMain.handle(IpcChannel.stop, async () => {
    await controller.stop()
  })

  ipcMain.handle(IpcChannel.openRadmin, () => openRadmin())

  ipcMain.handle(IpcChannel.pickWorldFolder, async () => {
    const window = getWindow()
    const options = { properties: ['openDirectory' as const] }
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
    return result.canceled ? undefined : result.filePaths[0]
  })

  ipcMain.handle(IpcChannel.copyText, (_event, text: string) => clipboard.writeText(text))
  ipcMain.handle(IpcChannel.getLatestMinecraftVersion, () => fetchLatestRelease())

  return controller
}
