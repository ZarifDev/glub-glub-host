import { app, clipboard, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { mkdir } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { dirname } from 'node:path'
import type { CommandAccess } from '../../shared/command-access'
import type { CreateGroupRequest, GroupFolder, HostLock, HostingMode, MinecraftLauncher, PhotoSource, ServerOptions, StorageKind, StoredRepo, WorldRepo } from '../../shared/contract'
import type { NewWorld } from '../../shared/new-world'
import { IpcChannel } from '../../shared/ipc-channels'
import { findActiveGroup } from '../../shared/world-repo'
import type { Accounts } from '../account/accounts'
import type { GoogleLogin } from '../account/google-login'
import type { LoginFlow } from '../account/login-flow'
import { pickSkin } from '../account/pick-skin'
import { pickPhoto } from '../account/pick-photo'
import type { ProfileStore } from '../account/profile-store'
import { backupsDirFor } from '../app/backups-dir'
import type { AutoUpdate } from '../app/auto-update'
import type { ChunkDiagnostics } from '../session/minecraft/chunk-diagnostics'
import { getLogsDir } from '../app/file-log'
import type { GroupService } from '../group/group-service'
import { listLauncherShortcuts, openLauncher } from '../launcher/launcher-service'
import { listInstalledPacks } from '../mods/installed-packs'
import { readPackTarget } from '../mods/pack-target'
import { describeServerMemory } from '../session/minecraft/memory-budget'
import type { SessionController } from '../session/session-controller'
import { changeAutoSync, changeBackupLimit, changeBackupsDir, changeOpensAtLogin, changeServerMemory, changeSavesDir, changeSyncInterval } from '../settings/local-settings'
import { runChecks } from '../setup/checks'
import { openRadmin } from '../setup/radmin'
import { downloadAndRunRadminInstaller } from '../setup/radmin-installer'
import { listMinecraftVersions } from '../setup/version-manifest'
import { pathExists } from '../storage/stored-file'
import { savesDirOf } from '../world/saves-dir'
import type { WorldLocation } from '../world/world-location'

const HTTPS_ONLY_MESSAGE = 'Só links https'
const NO_GROUP_MESSAGE = 'Entre em um servidor primeiro'

export interface IpcDeps {
  getWindow(): BrowserWindow | undefined
  profiles: ProfileStore
  loginFlow: LoginFlow
  googleLogin: GoogleLogin
  accounts: Accounts
  groups: GroupService
  diagnostics: ChunkDiagnostics
  sessions: SessionController
  autoUpdate: AutoUpdate
  worldLocation: WorldLocation
  hasUnsentWorld(repo: WorldRepo): Promise<boolean>
  adoptGameNick: () => Promise<void>
}

async function openExternal(url: string): Promise<void> {
  if (new URL(url).protocol !== 'https:') throw new Error(HTTPS_ONLY_MESSAGE)
  await shell.openExternal(url)
}

/** Until the first pull the world folder does not exist; opening the saves folder avoids an empty fake world. */
async function resolveGroupFolder(worldLocation: WorldLocation, group: WorldRepo): Promise<string> {
  const worldDir = await worldLocation.resolveWorldDir(group)
  return (await pathExists(worldDir)) ? worldDir : dirname(worldDir)
}

async function openFolder(path: string): Promise<void> {
  await mkdir(path, { recursive: true })
  const failure = await shell.openPath(path)
  if (failure) throw new Error(failure)
}

async function openGroupFolder(deps: Pick<IpcDeps, 'profiles' | 'worldLocation'>, folder: GroupFolder): Promise<void> {
  const group = findActiveGroup(await deps.profiles.load())
  if (!group) throw new Error(NO_GROUP_MESSAGE)
  if (folder === 'backups') return openFolder(backupsDirFor(group, (await deps.profiles.load()).settings))
  await openFolder(await resolveGroupFolder(deps.worldLocation, group))
}

async function pickFolder(window: BrowserWindow | undefined): Promise<string | undefined> {
  const options = { properties: ['openDirectory' as const] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  return result.canceled ? undefined : result.filePaths[0]
}

async function pickModFiles(window: BrowserWindow | undefined): Promise<string[]> {
  const options = { properties: ['openFile' as const, 'multiSelections' as const], filters: [{ name: 'Mod ou modpack', extensions: ['jar', 'zip', 'mrpack'] }] }
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  return result.canceled ? [] : result.filePaths
}

async function pickMinecraftFolder({ getWindow, profiles, sessions, hasUnsentWorld }: IpcDeps): Promise<void> {
  sessions.assertIdle()
  const picked = await pickFolder(getWindow())
  if (picked) await changeSavesDir(profiles, savesDirOf(picked), hasUnsentWorld)
}

const MODS_ON_THE_WAY_MESSAGE = 'Espere o envio dos mods'

/** Answers whether a request from a screen is still being worked on. */
export function registerIpc(deps: IpcDeps): () => boolean {
  let pendingRequests = 0
  const handle = <Args extends unknown[]>(channel: string, run: (event: IpcMainInvokeEvent, ...args: Args) => unknown): void =>
    ipcMain.handle(channel, async (event, ...args) => {
      pendingRequests++
      try {
        return await run(event, ...(args as Args))
      } finally {
        pendingRequests--
      }
    })
  const { getWindow, profiles, loginFlow, googleLogin, accounts, groups, sessions, autoUpdate } = deps
  // The window can ask before the start-up detection ends, and the nick must not be asked for in vain.
  handle(IpcChannel.getProfile, async () => {
    if (!(await profiles.load()).playerName) await deps.adoptGameNick().catch((error) => console.warn('Nick do jogo não detectado', error))
    return profiles.load()
  })
  handle(IpcChannel.setPhotoSource, async (_event, photoSource: PhotoSource) => {
    await profiles.update((profile) => ({ ...profile, photoSource }))
  })

  handle(IpcChannel.choosePhoto, async () => {
    const photo = await pickPhoto(getWindow())
    if (photo) await profiles.update((profile) => ({ ...profile, photo, photoSource: 'custom' }))
  })

  handle(IpcChannel.chooseSkin, async () => {
    const skin = await pickSkin(getWindow())
    if (skin) await profiles.update((profile) => ({ ...profile, skin }))
  })

  handle(IpcChannel.removeSkin, async () => {
    await profiles.update((profile) => ({ ...profile, skin: undefined }))
  })

  /** Signing in ends in the browser, and the person goes on in the app. */
  const thenShowApp = async <Result>(signIn: Promise<Result>): Promise<Result> => {
    const result = await signIn
    const window = getWindow()
    window?.show()
    window?.focus()
    return result
  }
  handle(IpcChannel.startLogin, () => loginFlow.start())
  handle(IpcChannel.finishLogin, () => thenShowApp(loginFlow.finish()))
  handle(IpcChannel.signInWithGoogle, () => thenShowApp(googleLogin.signIn()))
  handle(IpcChannel.cancelLogin, () => accounts.cancelSignIn())
  handle(IpcChannel.logout, (_event, kind?: StorageKind) => groups.logout(kind))

  handle(IpcChannel.listMinecraftVersions, () => listMinecraftVersions())
  handle(IpcChannel.createGroup, async (_event, request: CreateGroupRequest) => {
    const uninvited = await groups.createGroup(request)
    // Not waited for: a modpack may take many minutes, and the server's page shows how far it is.
    groups.mods.sendPendingMods().then((hasSent) => hasSent && sessions.wakeSync(), (error: unknown) => console.warn('Mods do servidor novo não enviados', error))
    return uninvited
  })
  handle(IpcChannel.moveGroup, (_event, repo: WorldRepo, storage: StorageKind, isOldErased: boolean) => groups.moveGroup(repo, storage, isOldErased))
  handle(IpcChannel.cancelGroupMove, () => groups.cancelGroupMove())
  handle(IpcChannel.requestJoin, (_event, repo: StoredRepo) => groups.requestJoin(repo))
  handle(IpcChannel.requestJoinWithCode, (_event, inviteCode: string) => groups.requestJoinWithCode(inviteCode))
  handle(IpcChannel.cancelJoin, () => groups.cancelJoin())
  handle(IpcChannel.answerJoinRequest, (_event, login: string, isAccepted: boolean) =>
    groups.answerJoinRequest(login, isAccepted)
  )
  handle(IpcChannel.switchGroup, (_event, repo: WorldRepo) => groups.switchGroup(repo))
  handle(IpcChannel.leaveGroup, (_event, repo: WorldRepo) => groups.leaveGroup(repo))
  handle(IpcChannel.deleteGroup, (_event, repo: WorldRepo) => groups.deleteGroup(repo))
  handle(IpcChannel.readInviteCode, (_event, repo?: WorldRepo) => groups.readInviteCode(repo))
  handle(IpcChannel.renameGroup, (_event, repo: WorldRepo, name: string) => groups.renameGroup(repo, name))
  handle(IpcChannel.removeMember, (_event, repo: WorldRepo, login: string) => groups.removeMember(repo, login))
  handle(IpcChannel.inviteMember, (_event, repo: WorldRepo, login: string) => groups.inviteMember(repo, login))
  handle(IpcChannel.listInvitedLogins, (_event, repo: WorldRepo) => groups.listInvitedLogins(repo))
  handle(IpcChannel.listReceivedInvites, () => groups.listReceivedInvites())
  handle(IpcChannel.declineInvite, (_event, repo: StoredRepo) => groups.declineInvite(repo))
  handle(IpcChannel.replaceWorld, async (_event, repo: WorldRepo, folder: string) => {
    await groups.replaceWorld(repo, folder)
    sessions.wakeSync()
  })
  handle(IpcChannel.deleteWorld, (_event, repo: WorldRepo, newWorld: NewWorld) => groups.deleteWorld(repo, newWorld))
  handle(IpcChannel.cancelModUpload, (_event, id: string) => groups.mods.cancelModUpload(id))
  handle(IpcChannel.publishMods, async (_event, folder: string) => {
    await groups.mods.runModUpload((upload) => groups.mods.publishMods(folder, undefined, upload))
    sessions.wakeSync()
  })
  handle(IpcChannel.checkModsUpdate, () => groups.mods.checkModsUpdate())
  handle(IpcChannel.updateMods, async () => {
    await groups.mods.updateMods()
    sessions.wakeSync()
  })
  handle(IpcChannel.pickModFiles, () => pickModFiles(getWindow()))
  handle(IpcChannel.addMods, async (_event, paths: string[]) => {
    await groups.mods.runModUpload((upload) => groups.mods.addMods(paths, upload))
    sessions.wakeSync()
  })
  handle(IpcChannel.listPendingMods, () => groups.mods.listPendingMods())
  handle(IpcChannel.removePendingMod, (_event, path: string) => groups.mods.removePendingMod(path))
  handle(IpcChannel.setModGameOnly, async (_event, repo: WorldRepo, sha1: string, isGameOnly: boolean) => {
    await groups.mods.setModGameOnly(repo, sha1, isGameOnly)
  })

  handle(IpcChannel.setPackGameOnly, async (_event, repo: WorldRepo, isGameOnly: boolean) => {
    await groups.mods.setPackGameOnly(repo, isGameOnly)
  })

  handle(IpcChannel.removeAddedMod, async (_event, sha1: string) => {
    await groups.mods.removeAddedMod(sha1)
    sessions.wakeSync()
  })
  handle(IpcChannel.removePack, async () => {
    await groups.mods.removePack()
    sessions.wakeSync()
  })
  handle(IpcChannel.listInstalledPacks, () => listInstalledPacks())
  handle(IpcChannel.readPackTarget, (_event, path: string) => readPackTarget(path))
  handle(IpcChannel.listPcMods, () => groups.mods.listPcMods())
  handle(IpcChannel.listMembers, (_event, repo?: WorldRepo) => groups.listMembers(repo))
  handle(IpcChannel.getGroupInfo, (_event, repo?: WorldRepo) => groups.overview.getGroupInfo(repo))
  handle(IpcChannel.getGroupActivity, (_event, repo: WorldRepo) => groups.overview.getGroupActivity(repo))
  handle(IpcChannel.joinRadmin, () => groups.joinRadmin())
  handle(IpcChannel.updateRadmin, (_event, repo: WorldRepo, network: string, password: string) =>
    groups.updateRadmin(repo, network, password)
  )

  handle(IpcChannel.setOperator, (_event, repo: WorldRepo, login: string, isOperator: boolean) => groups.setOperator(repo, login, isOperator))
  handle(IpcChannel.setCommandAccess, async (_event, repo: WorldRepo, login: string, access: CommandAccess) => {
    await groups.setCommandAccess(repo, login, access)
    sessions.refreshCommandAccess(repo)
  })
  handle(IpcChannel.kickMember, (_event, repo: WorldRepo, login: string) => sessions.kickMember(repo, login))
  handle(IpcChannel.setMinecraftVersion, (_event, repo: WorldRepo, version: string) => groups.setMinecraftVersion(repo, version))
  handle(IpcChannel.setOnlineMode, (_event, repo: WorldRepo, isOnlineMode: boolean) => groups.setOnlineMode(repo, isOnlineMode))
  handle(IpcChannel.setServerOptions, (_event, repo: WorldRepo, options: ServerOptions) => groups.setServerOptions(repo, options))
  handle(IpcChannel.listBackups, () => groups.listBackups())
  handle(IpcChannel.deleteLocalBackup, (_event, repo: WorldRepo, name: string) => groups.deleteLocalBackup(repo, name))

  handle(IpcChannel.runChecks, () => runChecks(() => deps.worldLocation.findSavesDir()))
  handle(IpcChannel.listLauncherShortcuts, () => listLauncherShortcuts())
  handle(IpcChannel.returnToGame, (_event, repo: WorldRepo) => sessions.returnToGame(repo))
  handle(IpcChannel.openLauncher, (_event, launcher: MinecraftLauncher) => openLauncher(launcher, sessions.gameDirs))
  handle(IpcChannel.play, async (_event, repo: WorldRepo, mode?: HostingMode) => {
    // Settings share the world's branch: one written after the server opens would keep its world from being sent.
    await groups.whenSettingsSaved()
    // Opened without them, the world would be born without what the mods put in it.
    if (groups.mods.isPublishing) throw new Error(MODS_ON_THE_WAY_MESSAGE)
    await sessions.play(repo, mode === 'lan' ? 'lan' : mode && 'server')
  })
  handle(IpcChannel.diagnoseChunks, (_event, repo: WorldRepo) =>
    deps.diagnostics.record(() => sessions.diagnosticPid(repo), sessions.diagnosticSources(repo)))
  handle(IpcChannel.markStall, (_event, id: string) => deps.diagnostics.markStall(id))
  handle(IpcChannel.stop, (_event, repo: WorldRepo) => sessions.stop(repo))
  handle(IpcChannel.closeRemoteServer, (_event, repo: WorldRepo, host: Pick<HostLock, 'login' | 'startedAt'>) => sessions.closeRemoteServer(repo, host))
  handle(IpcChannel.cancelTransfer, () => sessions.cancelTransfer())
  handle(IpcChannel.installUpdate, () => autoUpdate.install())
  handle(IpcChannel.checkForUpdate, () => autoUpdate.checkNow())
  handle(IpcChannel.getAppVersion, () => app.getVersion())
  handle(IpcChannel.openLogsFolder, () => openFolder(getLogsDir()))

  handle(IpcChannel.openRadmin, () => openRadmin())
  handle(IpcChannel.installRadmin, () => downloadAndRunRadminInstaller())
  handle(IpcChannel.openExternal, (_event, url: string) => openExternal(url))
  handle(IpcChannel.pickWorldFolder, () => pickFolder(getWindow()))
  handle(IpcChannel.openGroupFolder, (_event, folder: GroupFolder) => openGroupFolder(deps, folder))
  handle(IpcChannel.pickMinecraftFolder, () => pickMinecraftFolder(deps))
  handle(IpcChannel.pickBackupsFolder, async () => {
    const picked = await pickFolder(getWindow())
    if (picked) await changeBackupsDir(profiles, picked)
  })
  handle(IpcChannel.resetBackupsFolder, () => changeBackupsDir(profiles, undefined))
  handle(IpcChannel.setBackupLimit, (_event, limit: number) => changeBackupLimit(profiles, limit))
  handle(IpcChannel.getServerMemory, () => describeServerMemory(totalmem()))
  handle(IpcChannel.setServerMemory, (_event, memoryMb?: number) => changeServerMemory(profiles, memoryMb))
  handle(IpcChannel.setAutoSync, async (_event, isEnabled: boolean) => {
    await changeAutoSync(profiles, isEnabled)
    sessions.wakeSync()
  })
  handle(IpcChannel.setOpensAtLogin, (_event, opensAtLogin: boolean) => changeOpensAtLogin(profiles, opensAtLogin))
  handle(IpcChannel.setSyncInterval, async (_event, minutes: number) => {
    await changeSyncInterval(profiles, minutes)
    sessions.wakeSync()
  })
  handle(IpcChannel.readClipboard, () => clipboard.readText())
  handle(IpcChannel.copyText, (_event, text: string) => clipboard.writeText(text))
  return () => pendingRequests > 0
}
