import { app, Menu, type BrowserWindow } from 'electron'
import type { LocalProfile, WorldRepo } from '../shared/contract'
import { IDLE_JOIN_STATE } from '../shared/initial-states'
import { IpcChannel } from '../shared/ipc-channels'
import { LoginFlow } from './account/login-flow'
import { ProfileStore } from './account/profile-store'
import { TokenStore } from './account/token-store'
import { getProfilePath, getServerDir, getTokenPath } from './app/app-paths'
import { AutoUpdate } from './app/auto-update'
import { guardClose } from './app/close-guard'
import { ensureFirewallRules } from './app/firewall'
import { createMainWindow } from './app/main-window'
import { GroupService } from './group/group-service'
import { registerIpc } from './ipc/register-ipc'
import { RendererEvents } from './ipc/renderer-events'
import { GroupBeacon } from './lan/group-beacon'
import { killOrphanServer } from './session/minecraft/orphan-server'
import { PlaySession } from './session/play-session'
import { membershipOf, SessionController } from './session/session-controller'
import { hasUnsentWorld, resetSyncState } from './sync/sync-state'
import { waitForRadminIp } from './setup/radmin'
import { ensureRuntime } from './setup/server-jar'
import { pathExists } from './storage/stored-file'
import { moveFolder } from './world/move-folder'
import { detectSavesDir, diskEnvironment } from './world/saves-dir'
import { WorldLocation } from './world/world-location'

async function moveServerDir(from: WorldRepo, to: WorldRepo): Promise<void> {
  const source = getServerDir(from)
  const target = getServerDir(to)
  if (source === target || !(await pathExists(source))) return
  await moveFolder(source, target)
}

function startApp(): void {
  let mainWindow: BrowserWindow | undefined
  const events = new RendererEvents(() => mainWindow)

  const profiles = new ProfileStore({ path: getProfilePath(), onChange: (profile) => void applyProfile(profile) })
  const loginFlow = new LoginFlow({ profiles, tokens: new TokenStore(getTokenPath()) })
  const firewall = { hasRules: () => profiles.hasFirewallRules(), markRules: () => profiles.markFirewallRules() }
  const worldLocation = new WorldLocation({ profiles, detectSavesDir: () => detectSavesDir(diskEnvironment(app.getPath('appData'))) })

  const sessions = new SessionController({
    publishStatus: (status) => events.send(IpcChannel.sessionStatus, status),
    createSession: ({ profile, group, account, credentials }, publishStatus) =>
      new PlaySession({
        repo: group,
        credentials,
        login: account.login,
        playerName: profile.playerName,
        serverDir: getServerDir(group),
        resolveWorldDir: () => worldLocation.resolveWorldDir(group),
        readBackupLimit: async () => (await profiles.load()).settings.backupLimit,
        publishStatus,
        waitForRadminIp,
        ensureRuntime,
        ensureFirewallRules: () => ensureFirewallRules(firewall),
        killOrphanServer
      })
  })

  const beacon = new GroupBeacon({
    onNearbyGroups: (groups) => events.send(IpcChannel.nearbyGroups, groups),
    onJoinRequests: (requests) => events.send(IpcChannel.joinRequests, requests),
    onJoinDeclined: (repo) => groups.markDeclined(repo)
  })

  const groups = new GroupService({
    profiles,
    beacon,
    loadCredentials: () => loginFlow.loadCredentials(),
    logout: () => loginFlow.logout(),
    publishJoinState: (state) => events.send(IpcChannel.joinState, state),
    isSessionActive: () => sessions.isActive,
    resetSyncState: (repo) => resetSyncState(getServerDir(repo)),
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo)),
    moveLocalGroup: (from, to) => {
      sessions.detach()
      return moveServerDir(from, to)
    }
  })

  const autoUpdate = new AutoUpdate({
    publish: (state) => events.send(IpcChannel.updateState, state),
    isHosting: () => sessions.isActive
  })

  async function applyProfile(profile: LocalProfile): Promise<void> {
    events.send(IpcChannel.profile, profile)
    const credentials = await loginFlow.loadCredentials()
    groups.applyProfile(profile, credentials)
    sessions.attach(membershipOf(profile, credentials))
  }

  registerIpc({
    getWindow: () => mainWindow,
    profiles,
    loginFlow,
    groups,
    sessions,
    autoUpdate,
    worldLocation,
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo))
  })

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('will-quit', () => {
    beacon.close()
    sessions.killServer()
  })

  app.on('window-all-closed', () => app.quit())

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    const window = createMainWindow()
    mainWindow = window
    window.webContents.on('did-finish-load', () => events.replay())
    guardClose(window, { isActive: () => sessions.isActive, stop: () => sessions.stop() })
    events.send(IpcChannel.joinState, IDLE_JOIN_STATE)
    await killOrphanServer().catch((error) => console.warn('Servidor antigo não encerrado', error))
    beacon.start()
    await applyProfile(await profiles.load())
    await worldLocation.findSavesDir().catch((error) => console.warn('Pasta do Minecraft não detectada', error))
    autoUpdate.start()
    await groups.refreshGroupSettings().catch((error) => console.warn('Configuração do grupo não atualizada', error))
  }).catch((error) => console.error('Falha ao iniciar', error))
}

if (app.requestSingleInstanceLock()) startApp()
else app.quit()
