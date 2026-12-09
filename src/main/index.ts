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
import { watchConnectivity } from './app/connectivity-watch'
import { writeConsoleToFile } from './app/file-log'
import { applyLoginItem, isLoginLaunch } from './app/login-item'
import { syncAllGroupsOnce } from './app/login-sync'
import { ensureFirewallRules } from './app/firewall'
import { createMainWindow } from './app/main-window'
import { GroupService } from './group/group-service'
import { registerIpc } from './ipc/register-ipc'
import { RendererEvents } from './ipc/renderer-events'
import { GroupBeacon } from './lan/group-beacon'
import { killOrphanNetwork } from './network/core-process'
import { openRouteToHost } from './network/host-route'
import { findOwnServerAddress } from './network/server-address'
import { networkMembershipOf, VirtualNetwork, type NetworkMembership } from './network/virtual-network'
import { killOrphanServer } from './session/minecraft/orphan-server'
import { PlaySession } from './session/play-session'
import { membershipOf, SessionController } from './session/session-controller'
import { hasUnsentWorld, resetSyncState } from './sync/sync-state'
import { syncPathsFor } from './sync/sync-paths'
import { getEasyTierPaths } from './setup/easytier-runtime'
import { ensureRuntime } from './setup/server-jar'
import { pathExists } from './storage/stored-file'
import { moveFolder } from './world/move-folder'
import { detectSavesDir, diskEnvironment } from './world/saves-dir'
import { WorldLocation } from './world/world-location'
import { findActiveGroup, isOwnedBy } from '../shared/world-repo'

const MS_PER_MINUTE = 60_000

async function moveServerDir(from: WorldRepo, to: WorldRepo): Promise<void> {
  const source = getServerDir(from)
  const target = getServerDir(to)
  if (source === target || !(await pathExists(source))) return
  await moveFolder(source, target)
}

interface LoginSyncRun {
  abort: AbortController
  done: Promise<void>
}

function startApp(): void {
  let mainWindow: BrowserWindow | undefined
  let isWindowStarted = false
  let loginSync: LoginSyncRun | undefined
  let isBackgroundSyncOn = true
  const events = new RendererEvents(() => mainWindow)

  const profiles = new ProfileStore({ path: getProfilePath(), onChange: (profile) => void applyProfile(profile) })
  const loginFlow = new LoginFlow({ profiles, tokens: new TokenStore(getTokenPath()) })
  const firewall = {
    rulesVersion: () => profiles.firewallRulesVersion(),
    markRules: (version: number) => profiles.markFirewallRules(version),
    networkCorePath: getEasyTierPaths().core
  }
  let firewallRules: Promise<void> | undefined
  const ensureFirewall = (): Promise<void> => (firewallRules ??= ensureFirewallRules(firewall))
  const network = new VirtualNetwork()
  let latestNetworkMembership: NetworkMembership | undefined
  const worldLocation = new WorldLocation({ profiles, detectSavesDir: () => detectSavesDir(diskEnvironment(app.getPath('appData'))) })

  const readSettings = async () => (await profiles.load()).settings
  const sessions = new SessionController({
    publishStatus: (status) => events.send(IpcChannel.sessionStatus, status),
    publishSyncStatus: (status) => events.send(IpcChannel.syncStatus, status),
    createSession: ({ profile, group, account, credentials }, publishers) =>
      new PlaySession({
        repo: group,
        credentials,
        login: account.login,
        playerName: profile.playerName,
        isGroupOwner: isOwnedBy(group, account.login),
        serverDir: getServerDir(group),
        resolveWorldDir: () => worldLocation.resolveWorldDir(group),
        readBackupLimit: async () => (await readSettings()).backupLimit,
        readSyncIntervalMs: async () => (await readSettings()).syncIntervalMinutes * MS_PER_MINUTE,
        isAutoSyncEnabled: async () => (await readSettings()).isAutoSyncEnabled,
        ...publishers,
        findServerAddress: (signal) => findOwnServerAddress(group, network, signal),
        openRouteToHost: (lock) => openRouteToHost(lock, group.network ? network : undefined),
        isNetworkPeerOnline: (ip) => network.isPeerOnline(ip),
        ensureRuntime,
        ensureFirewallRules: ensureFirewall,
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
    network,
    loadCredentials: () => loginFlow.loadCredentials(),
    logout: () => loginFlow.logout(),
    publishJoinState: (state) => events.send(IpcChannel.joinState, state),
    isSessionActive: () => sessions.isActive,
    resetSyncState: (repo) => resetSyncState(getServerDir(repo)),
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo)),
    backupsDirOf: (repo) => syncPathsFor(getServerDir(repo)).backups,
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
    isBackgroundSyncOn = profile.settings.isAutoSyncEnabled
    if (!isWindowStarted) return
    events.send(IpcChannel.profile, profile)
    const credentials = await loginFlow.loadCredentials()
    groups.applyProfile(profile, credentials)
    sessions.attach(membershipOf(profile, credentials))
    joinGroupNetwork(profile).catch((error) => console.warn('Rede do grupo não iniciada', error))
  }

  /**
   * The firewall prompt comes first, so Windows does not ask on its own when the core starts listening.
   * A profile change while the prompt is open wins over the one that waited for it.
   */
  async function joinGroupNetwork(profile: LocalProfile): Promise<void> {
    const membership = networkMembershipOf(profile)
    latestNetworkMembership = membership
    if (membership) await ensureFirewall()
    if (latestNetworkMembership === membership) network.join(membership)
  }

  registerIpc({
    getWindow: () => mainWindow,
    profiles,
    loginFlow,
    groups,
    sessions,
    autoUpdate,
    worldLocation,
    checks: {
      readActiveGroup: async () => findActiveGroup(await profiles.load()),
      readOwnNetworkIp: () => network.ownIp,
      readNetworkSetup: () => network.setupDetail,
      retryNetworkSetup: () => network.retrySetup()
    },
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo))
  })

  /** The login launch stops first, so two syncs never touch the same world folder. */
  async function startWindow(): Promise<void> {
    if (isWindowStarted) return
    isWindowStarted = true
    loginSync?.abort.abort()
    await loginSync?.done
    Menu.setApplicationMenu(null)
    const window = createMainWindow()
    mainWindow = window
    window.webContents.on('did-finish-load', () => events.replay())
    guardClose(window, {
      isActive: () => sessions.isActive,
      keepsRunningInBackground: () => isBackgroundSyncOn,
      stop: () => sessions.shutdown()
    })
    events.send(IpcChannel.joinState, IDLE_JOIN_STATE)
    await killOrphanServer().catch((error) => console.warn('Servidor antigo não encerrado', error))
    await killOrphanNetwork().catch((error) => console.warn('Rede antiga não encerrada', error))
    beacon.start()
    const profile = await profiles.load()
    applyLoginItem(profile.settings.opensAtLogin)
    await applyProfile(profile)
    watchConnectivity(() => sessions.wakeSync())
    await worldLocation.findSavesDir().catch((error) => console.warn('Pasta do Minecraft não detectada', error))
    autoUpdate.start()
    await groups.refreshGroupSettings().catch((error) => console.warn('Configuração do grupo não atualizada', error))
  }

  /** Windows sign-in: no window, tray, LAN beacon or network; one pass over every group, then the process exits. */
  async function syncAtLoginThenQuit(): Promise<void> {
    const abort = new AbortController()
    const done = syncAllGroupsOnce({ profiles, loginFlow, worldLocation }, abort.signal).catch((error: unknown) => {
      if (!abort.signal.aborted) console.warn('Sincronização no login interrompida', error)
    })
    loginSync = { abort, done }
    await done
    if (!isWindowStarted) app.quit()
  }

  app.on('second-instance', () => {
    if (!isWindowStarted) return void startWindow().catch((error) => console.error('Falha ao abrir a janela', error))
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.on('will-quit', () => {
    beacon.close()
    network.close()
    sessions.killServer()
  })

  app.on('window-all-closed', () => app.quit())

  app
    .whenReady()
    .then(() => {
      writeConsoleToFile()
      return isLoginLaunch() ? syncAtLoginThenQuit() : startWindow()
    })
    .catch((error) => console.error('Falha ao iniciar', error))
}

if (app.requestSingleInstanceLock()) startApp()
else app.quit()
