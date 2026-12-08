import { BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import type { CreateGroupRequest, GroupInvite, LocalProfile } from '../shared/contract'
import { IpcChannel } from '../shared/ipc-channels'
import { AutoUpdate } from './auto-update'
import { runChecks } from './checks'
import { GroupCoordinator } from './group-coordinator'
import { LoginFlow } from './login-flow'
import { loadProfile, saveProfile } from './profile-store'
import { RendererEvents } from './renderer-events'
import { SessionController } from './session-controller'
import { openRadmin } from './setup/radmin'
import { fetchLatestRelease } from './setup/version-manifest'

type ProfileSettings = Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>

export interface MineServerRuntime {
  controller: SessionController
  events: RendererEvents
  start(): Promise<void>
}

async function openExternal(url: string): Promise<void> {
  if (new URL(url).protocol !== 'https:') throw new Error('Só links https')
  await shell.openExternal(url)
}

export function registerMineServerIpc(getWindow: () => BrowserWindow | undefined): MineServerRuntime {
  const events = new RendererEvents(getWindow)
  const controller = new SessionController((status) => events.send(IpcChannel.sessionStatus, status))
  const loginFlow = new LoginFlow()
  const coordinator = new GroupCoordinator(events, controller, loginFlow)
  const autoUpdate = new AutoUpdate(
    (state) => events.send(IpcChannel.updateState, state),
    () => controller.isActive
  )

  ipcMain.handle(IpcChannel.getProfile, () => loadProfile())
  ipcMain.handle(IpcChannel.saveProfile, async (_event, settings: ProfileSettings) => {
    await saveProfile({ ...(await loadProfile()), ...settings })
  })

  ipcMain.handle(IpcChannel.startLogin, async () => {
    const login = await loginFlow.start()
    await openExternal(login.verificationUri)
    return login
  })
  ipcMain.handle(IpcChannel.finishLogin, async () => {
    const account = await loginFlow.finish()
    await coordinator.applyProfile()
    return account
  })
  ipcMain.handle(IpcChannel.logout, () => coordinator.logout())

  ipcMain.handle(IpcChannel.listWorldRepos, () => coordinator.listWorldRepos())
  ipcMain.handle(IpcChannel.createGroup, (_event, request: CreateGroupRequest) => coordinator.createGroup(request))
  ipcMain.handle(IpcChannel.requestJoin, (_event, group: GroupInvite) => coordinator.requestJoin(group))
  ipcMain.handle(IpcChannel.requestJoinWithCode, (_event, inviteCode: string) => coordinator.requestJoinWithCode(inviteCode))
  ipcMain.handle(IpcChannel.cancelJoin, () => coordinator.cancelJoin())
  ipcMain.handle(IpcChannel.answerJoinRequest, (_event, login: string, isAccepted: boolean) =>
    coordinator.answerJoinRequest(login, isAccepted)
  )
  ipcMain.handle(IpcChannel.leaveGroup, () => coordinator.leaveGroup())

  ipcMain.handle(IpcChannel.runChecks, async () => runChecks(await loadProfile(), controller.currentStatus))
  ipcMain.handle(IpcChannel.getLatestMinecraftVersion, () => fetchLatestRelease())
  ipcMain.handle(IpcChannel.play, () => controller.start())
  ipcMain.handle(IpcChannel.stop, async () => {
    await controller.stop()
  })
  ipcMain.handle(IpcChannel.installUpdate, () => autoUpdate.install())

  ipcMain.handle(IpcChannel.openRadmin, () => openRadmin())
  ipcMain.handle(IpcChannel.openExternal, (_event, url: string) => openExternal(url))
  ipcMain.handle(IpcChannel.pickWorldFolder, async () => {
    const window = getWindow()
    const options = { properties: ['openDirectory' as const] }
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
    return result.canceled ? undefined : result.filePaths[0]
  })
  ipcMain.handle(IpcChannel.copyText, (_event, text: string) => clipboard.writeText(text))

  return {
    controller,
    events,
    start: async () => {
      await coordinator.start()
      autoUpdate.start()
    }
  }
}
