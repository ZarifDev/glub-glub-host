import { clipboard, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { CreateGroupRequest, GroupFolder, LocalProfile, WorldRepo } from '../../shared/contract'
import { IpcChannel } from '../../shared/ipc-channels'
import { findActiveGroup } from '../../shared/world-repo'
import type { LoginFlow } from '../account/login-flow'
import type { ProfileStore } from '../account/profile-store'
import { getServerDir } from '../app/app-paths'
import type { AutoUpdate } from '../app/auto-update'
import type { GroupService } from '../group/group-service'
import type { SessionController } from '../session/session-controller'
import { changeBackupLimit, changeSavesDir } from '../settings/local-settings'
import { runChecks } from '../setup/checks'
import { openRadmin } from '../setup/radmin'
import { listMinecraftVersions } from '../setup/version-manifest'
import { pathExists } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { savesDirOf } from '../world/saves-dir'
import type { WorldLocation } from '../world/world-location'

const HTTPS_ONLY_MESSAGE = 'Só links https'
const NO_GROUP_MESSAGE = 'Entre em um grupo primeiro'
const SESSION_ACTIVE_MESSAGE = 'Pare o servidor antes'

type ProfileSettings = Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>

export interface IpcDeps {
  getWindow(): BrowserWindow | undefined
  profiles: ProfileStore
  loginFlow: LoginFlow
  groups: GroupService
  sessions: SessionController
  autoUpdate: AutoUpdate
  worldLocation: WorldLocation
}

async function openExternal(url: string): Promise<void> {
  if (new URL(url).protocol !== 'https:') throw new Error(HTTPS_ONLY_MESSAGE)
  await shell.openExternal(url)
}

/** Until the first pull the world folder does not exist; opening the saves folder avoids an empty fake world. */
async function resolveGroupFolder(worldLocation: WorldLocation, group: WorldRepo, folder: GroupFolder): Promise<string> {
  if (folder === 'backups') return syncPathsFor(getServerDir(group)).backups
  const worldDir = await worldLocation.resolveWorldDir(group)
  return (await pathExists(worldDir)) ? worldDir : dirname(worldDir)
}

async function openGroupFolder(deps: Pick<IpcDeps, 'profiles' | 'worldLocation'>, folder: GroupFolder): Promise<void> {
  const group = findActiveGroup(await deps.profiles.load())
  if (!group) throw new Error(NO_GROUP_MESSAGE)
  const path = await resolveGroupFolder(deps.worldLocation, group, folder)
  await mkdir(path, { recursive: true })
  const failure = await shell.openPath(path)
  if (failure) throw new Error(failure)
}

async function pickFolder(window: BrowserWindow | undefined): Promise<string | undefined> {
  const options = { properties: ['openDirectory' as const] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  return result.canceled ? undefined : result.filePaths[0]
}

async function pickMinecraftFolder({ getWindow, profiles, sessions }: IpcDeps): Promise<void> {
  if (sessions.isActive) throw new Error(SESSION_ACTIVE_MESSAGE)
  const picked = await pickFolder(getWindow())
  if (picked) await changeSavesDir(profiles, savesDirOf(picked))
}

export function registerIpc(deps: IpcDeps): void {
  const { getWindow, profiles, loginFlow, groups, sessions, autoUpdate } = deps
  ipcMain.handle(IpcChannel.getProfile, () => profiles.load())
  ipcMain.handle(IpcChannel.saveProfile, async (_event, settings: ProfileSettings) => {
    const { playerName, hasAcceptedEula } = settings
    await profiles.update((profile) => ({ ...profile, playerName, hasAcceptedEula }))
  })

  ipcMain.handle(IpcChannel.startLogin, () => loginFlow.start())
  ipcMain.handle(IpcChannel.finishLogin, () => loginFlow.finish())
  ipcMain.handle(IpcChannel.cancelLogin, () => loginFlow.cancel())
  ipcMain.handle(IpcChannel.logout, () => groups.logout())

  ipcMain.handle(IpcChannel.listWorldRepos, () => groups.listWorldRepos())
  ipcMain.handle(IpcChannel.listMinecraftVersions, () => listMinecraftVersions())
  ipcMain.handle(IpcChannel.createGroup, (_event, request: CreateGroupRequest) => groups.createGroup(request))
  ipcMain.handle(IpcChannel.requestJoin, (_event, repo: WorldRepo) => groups.requestJoin(repo))
  ipcMain.handle(IpcChannel.requestJoinWithCode, (_event, inviteCode: string) => groups.requestJoinWithCode(inviteCode))
  ipcMain.handle(IpcChannel.cancelJoin, () => groups.cancelJoin())
  ipcMain.handle(IpcChannel.answerJoinRequest, (_event, login: string, isAccepted: boolean) =>
    groups.answerJoinRequest(login, isAccepted)
  )
  ipcMain.handle(IpcChannel.switchGroup, (_event, repo: WorldRepo) => groups.switchGroup(repo))
  ipcMain.handle(IpcChannel.leaveGroup, () => groups.leaveGroup())
  ipcMain.handle(IpcChannel.renameGroup, (_event, name: string) => groups.renameGroup(name))
  ipcMain.handle(IpcChannel.removeMember, (_event, login: string) => groups.removeMember(login))
  ipcMain.handle(IpcChannel.replaceWorld, (_event, folder: string) => groups.replaceWorld(folder))
  ipcMain.handle(IpcChannel.deleteWorld, () => groups.deleteWorld())
  ipcMain.handle(IpcChannel.listMembers, () => groups.listMembers())
  ipcMain.handle(IpcChannel.getGroupInfo, () => groups.getGroupInfo())
  ipcMain.handle(IpcChannel.updateRadmin, (_event, network: string, password: string) =>
    groups.updateRadmin(network, password)
  )

  ipcMain.handle(IpcChannel.runChecks, () => runChecks())
  ipcMain.handle(IpcChannel.play, () => sessions.play())
  ipcMain.handle(IpcChannel.stop, () => sessions.stop())
  ipcMain.handle(IpcChannel.installUpdate, () => autoUpdate.install())

  ipcMain.handle(IpcChannel.openRadmin, () => openRadmin())
  ipcMain.handle(IpcChannel.openExternal, (_event, url: string) => openExternal(url))
  ipcMain.handle(IpcChannel.pickWorldFolder, () => pickFolder(getWindow()))
  ipcMain.handle(IpcChannel.openGroupFolder, (_event, folder: GroupFolder) => openGroupFolder(deps, folder))
  ipcMain.handle(IpcChannel.pickMinecraftFolder, () => pickMinecraftFolder(deps))
  ipcMain.handle(IpcChannel.setBackupLimit, (_event, limit: number) => changeBackupLimit(profiles, limit))
  ipcMain.handle(IpcChannel.readClipboard, () => clipboard.readText())
  ipcMain.handle(IpcChannel.copyText, (_event, text: string) => clipboard.writeText(text))
}
