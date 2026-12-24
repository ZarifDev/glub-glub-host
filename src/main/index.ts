import { app, Menu, screen, shell, type BrowserWindow } from 'electron'
import { dirname, join } from 'node:path'
import type { Group, LocalProfile, WorldRepo } from '../shared/contract'
import { IDLE_SESSION_STATUS, IDLE_JOIN_STATE, MS_PER_MINUTE } from '../shared/initial-states'
import { describeHostedActivity } from '../shared/session-phases'
import { IpcChannel } from '../shared/ipc-channels'
import { Accounts } from './account/accounts'
import { detectPlayerName } from './account/detect-player-name'
import { LoginFlow } from './account/login-flow'
import { ProfileStore } from './account/profile-store'
import { GoogleLogin } from './account/google-login'
import { TokenStore } from './account/token-store'
import { backupsDirFor, defaultBackupsDir } from './app/backups-dir'
import { trashLocalGroup } from './app/trash-local-group'
import { getAutoInstallMarkPath, getGoogleTokenPath, getProfilePath, getRuntimeDir, getServerAvailabilityPath, getServerDir, getTokenPath, getWindowPlacementPath } from './app/app-paths'
import { AutoUpdate } from './app/auto-update'
import { findMissingMods } from './mods/missing-mods'
import { notifyModsChanged } from './app/mods-notifier'
import { createJoinNotifier } from './app/join-notifier'
import { guardClose } from './app/close-guard'
import { watchConnectivity } from './app/connectivity-watch'
import { getLogsDir, writeConsoleToFile } from './app/file-log'
import { cleanApp, discardInstalledDuplicate } from './app/app-cleanup'
import { readRuntimeNeeds } from './app/runtime-needs'
import { applyLoginItem, isLoginLaunch } from './app/login-item'
import { syncAllGroupsOnce } from './app/login-sync'
import { ensureFirewallRules } from './app/firewall'
import { createMainWindow } from './app/main-window'
import { registerWindowFrame } from './app/window-frame'
import { loadWindowPlacement, saveWindowPlacement } from './app/window-placement'
import { GroupService } from './group/group-service'
import { readMemberProfiles } from './group/member-profiles'
import { registerIpc } from './ipc/register-ipc'
import { RendererEvents } from './ipc/renderer-events'
import { GroupBeacon } from './lan/group-beacon'
import { LanAnnouncer } from './lan/lan-announcer'
import { killOrphanServer } from './session/minecraft/orphan-server'
import { MINECRAFT_PORT } from './session/minecraft/server-files'
import { findGoneGroups, keepServerListed, listedNameOf, listServerInGames, unlistServerInGames } from './session/minecraft/server-list'
import { ChunkDiagnostics } from './session/minecraft/chunk-diagnostics'
import { PlaySession } from './session/play-session'
import { membershipOf, SessionController } from './session/session-controller'
import { ServerAvailabilityStore } from './session/server-availability'
import { hasUnsentWorld, resetSyncState } from './sync/sync-state'
import { syncPathsFor } from './sync/sync-paths'
import { findRadminIp, waitForRadminIp } from './setup/radmin'
import { radminNetworks } from './setup/radmin-network'
import { RELAY_MOD_FILE, removeRelayMod } from './setup/relay-mod'
import { readGameNames } from './session/lan/game-names-source'
import { lanAgentCopyName, startLanAgent } from './session/lan/lan-agent'
import { ensureRuntime } from './setup/server-jar'
import { ExtrasCache } from './mods/extras-cache'
import { GroupMods } from './mods/group-mods'
import { listLauncherGameDirs } from './mods/launcher-game-dirs'
import { listLauncherModFolders } from './mods/local-mod-finder'
import { readLastServerMods } from './mods/server-mods-cache'
import { GAME_FOLDERS_RECORD, isAnyGameRunning } from './mods/running-games'
import { PRISM_DATA_FOLDER, findPrismGameDir, renamePrismInstance } from './mods/prism-instance'
import { CURSEFORGE_DATA_FOLDER, findCurseForgeGameDir, renameCurseForgeInstance } from './mods/curseforge-instance'
import { rejectCrashingMods } from './mods/server-crash'
import { pathExists } from './storage/stored-file'
import { carryPlayerData } from './world/carry-player-data'
import { moveFolder } from './world/move-folder'
import { detectSavesDir, diskEnvironment } from './world/saves-dir'
import { WorldLocation } from './world/world-location'
import { accountOf } from '../shared/storage-account'
import { findActiveGroup } from '../shared/world-repo'
import { MODS_FOLDER } from './mods/pack-folders'

const APP_ID = 'com.glubglubhost.app'
const LAN_AGENT_JAR = 'glub-lan-agent.jar'
// The app's own Java with jdk.attach, for games whose Java cannot attach.
const LAN_ATTACHER = 'lan-attacher'
const lanAgentDir = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build-agent')
const GROUP_SETTINGS_REFRESH_MS = 10 * MS_PER_MINUTE
const PENDING_MODS_RETRY_MS = MS_PER_MINUTE / 2
// Looked at often, done seldom: only a moment with nothing going on is used.
const CLEANUP_CHECK_MS = 30 * MS_PER_MINUTE
const GAME_NICK_RETRY_MS = 10_000
const CLEANUP_INTERVAL_MS = 6 * 60 * MS_PER_MINUTE
const CLEANUP_READ_TIMEOUT_MS = MS_PER_MINUTE
// As in app-update.yml, which electron-builder names after the package.
const UPDATER_CACHE_FOLDER = 'glub-glub-host-updater'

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
  // Windows only shows notifications from an app it can name.
  app.setAppUserModelId(APP_ID)
  let mainWindow: BrowserWindow | undefined
  let isWindowStarted = false
  let loginSync: LoginSyncRun | undefined
  let isBackgroundSyncOn = true
  const events = new RendererEvents(() => mainWindow)

  const profiles = new ProfileStore({ path: getProfilePath(), onChange: (profile) => void applyProfile(profile) })
  const loginFlow = new LoginFlow({ profiles, tokens: new TokenStore(getTokenPath()) })
  const googleLogin = new GoogleLogin({ profiles, tokens: new TokenStore(getGoogleTokenPath()), openBrowser: (url) => shell.openExternal(url) })
  const accounts = new Accounts(loginFlow, googleLogin)
  const firewall = { hasRules: () => profiles.hasHostingFirewallRules(), markRules: () => profiles.markHostingFirewallRules() }
  const worldLocation = new WorldLocation({ profiles, detectSavesDir: () => detectSavesDir(diskEnvironment(app.getPath('appData'))) })

  const lanAnnouncer = new LanAnnouncer(MINECRAFT_PORT, findRadminIp)
  const prismDir = join(app.getPath('appData'), PRISM_DATA_FOLDER)
  const curseForgeDir = join(app.getPath('appData'), CURSEFORGE_DATA_FOLDER)
  const readSettings = async () => (await profiles.load()).settings
  const extrasCache = new ExtrasCache(join(getRuntimeDir(), 'pack-extras'))
  let restoreServerList = async (): Promise<void> => {}
  const listGroupServer = keepServerListed(async (group, address) => {
    const savesDir = await worldLocation.findSavesDirOf(group)
    // The game keeps the list next to its saves folder.
    const ownDirs = [savesDir && dirname(savesDir), await findPrismGameDir(prismDir, group), await findCurseForgeGameDir(curseForgeDir, group)].filter((dir): dir is string => Boolean(dir))
    const runningRecord = join(dirname(syncPathsFor(getServerDir(group)).game), GAME_FOLDERS_RECORD)
    await listServerInGames([...ownDirs, ...(await listLauncherGameDirs(runningRecord))], listedNameOf(group), address)
  })
  let knownGroups: Group[] = []
  const unlistGroup = async (gone: Group, remaining: Group[], savesDir?: string): Promise<void> => {
    const dirs = savesDir ? [dirname(savesDir)] : []
    // A renamed group's folders already carry the new name, so the remaining groups' are looked at too.
    for (const group of [gone, ...remaining]) {
      const gameDir = syncPathsFor(getServerDir(group)).game
      const prismGameDir = await findPrismGameDir(prismDir, group)
      const curseForgeGameDir = await findCurseForgeGameDir(curseForgeDir, group)
      if (curseForgeGameDir) dirs.push(curseForgeGameDir)
      dirs.push(gameDir, ...(prismGameDir ? [prismGameDir] : []), ...(await listLauncherGameDirs(join(dirname(gameDir), GAME_FOLDERS_RECORD))))
    }
    await unlistServerInGames(dirs, listedNameOf(gone))
  }
  const sessions = new SessionController({
    availability: new ServerAvailabilityStore(getServerAvailabilityPath()),
    publishStatus: (status) => events.send(IpcChannel.sessionStatus, status, status.repo),
    publishSyncStatus: (status) => events.send(IpcChannel.syncStatus, status, status.repo),
    createSession: ({ profile, group, account, credentials }, publishers) => {
      // The session of the group being left no longer answers for the address it listed.
      restoreServerList().catch((error: unknown) => console.warn('Lista do Multijogador não restaurada', error))
      const mods = new GroupMods({
        repo: group,
        credentials,
        serverDir: getServerDir(group),
        minecraftDir: join(app.getPath('appData'), '.minecraft'),
        prismDir,
        curseForgeDir,
        extrasCache,
        readMemberProfiles: () => readMemberProfiles(group, credentials),
        onModsChanged: () => notifyModsChanged(group.name),
        worldLocation
      })
      return new PlaySession({
        prepareMods: (run) => mods.prepare(run),
        closeMods: () => mods.close(),
        findMissingMods: (playerName, runDir) => findMissingMods(getServerDir(group), playerName, runDir),
        readGameDirs: () => mods.gameDirs,
        findOpenGames: (reachedDirs) => mods.findOpenGames(reachedDirs),
        startLanAgent: startLanAgent(join(lanAgentDir, LAN_AGENT_JAR), join(app.getPath('userData'), 'runtime'), join(lanAgentDir, LAN_ATTACHER, 'bin', 'java.exe')),
        readGameNames,
        readMembers: () => readMemberProfiles(group, credentials),
        removeRelayMod: () => removeRelayMod(getServerDir(group)),
        repo: group,
        credentials,
        login: account.login,
        playerName: profile.playerName || account.login,
        serverDir: getServerDir(group),
        resolveWorldDir: () => worldLocation.resolveWorldDir(group),
        carryPlayerData: async () => carryPlayerData(await worldLocation.resolveWorldDir(group), (await readMemberProfiles(group, credentials)).map(({ nick, previousNicks = [] }) => ({ nick, previousNicks }))),
        readBackupLimit: async () => (await readSettings()).backupLimit,
        readServerMemoryMb: async () => (await readSettings()).serverMemoryMb,
        readBackupsDir: async () => backupsDirFor(group, await readSettings()),
        readSyncIntervalMs: async () => (await readSettings()).syncIntervalMinutes * MS_PER_MINUTE,
        isAutoSyncEnabled: async () => (await readSettings()).isAutoSyncEnabled,
        ...publishers,
        publishStatus: (status) => {
          publishers.publishStatus(status)
          beacon.shareActivity(group, describeHostedActivity(status.phase))
          lanAnnouncer.show(status.phase === 'hosting' ? group.name : undefined)
          restoreServerList = () => listGroupServer(group, IDLE_SESSION_STATUS)
          listGroupServer(group, status).catch((error: unknown) => console.warn('Servidor não adicionado ao Multijogador', error))
          if (status.host?.movedTo) groups.refreshGroupSettings().catch((error: unknown) => console.warn('Novo lugar do servidor não seguido', error))
        },
        loginAtAddress: (address) => beacon.loginAtAddress(group, address),
        readLoginsInGame: () => beacon.loginsInGame(group),
        shareLoginsInGame: (read) => beacon.shareLoginsInGame(read),
        waitForRadminIp,
        joinRadminNetwork: async (signal) => {
          // The owner may have changed the network since the app opened.
          await groups.refreshGroupSettings().catch((error: unknown) => console.warn('Rede do servidor não conferida', error))
          await groups.joinNetwork(group, signal)
        },
        ensureRuntime,
        ensureFirewallRules: () => ensureFirewallRules(firewall),
        killOrphanServer,
        rejectCrashingMods: (since) => rejectCrashingMods(getServerDir(group), since)
      })
    }
  })

  const notifyJoinRequests = createJoinNotifier(() => {
    mainWindow?.show()
    mainWindow?.focus()
  })
  const beacon = new GroupBeacon({
    onNearbyGroups: (groups) => events.send(IpcChannel.nearbyGroups, groups),
    onPresenceChanged: (presence) => events.send(IpcChannel.presence, presence),
    onGroupActivity: (activity) => events.send(IpcChannel.groupActivity, activity),
    onJoinRequests: (requests) => {
      events.send(IpcChannel.joinRequests, requests)
      notifyJoinRequests(requests)
    },
    onJoinDeclined: (repo) => groups.markDeclined(repo)
  })

  const groups = new GroupService({
    profiles,
    beacon,
    loadCredentials: (kind) => accounts.loadCredentials(kind),
    logout: (kind) => accounts.signOut(kind),
    publishJoinState: (state) => events.send(IpcChannel.joinState, state),
    modDigestCachePath: join(getRuntimeDir(), 'mod-digests.json'),
    jarHashesPath: join(getRuntimeDir(), 'jar-hashes.json'),
    extrasCache,
    publishModUpload: (id) => events.send(IpcChannel.modUpload, id),
    publishModsProgress: (progress) => events.send(IpcChannel.modsProgress, progress),
    publishMoveProgress: (progress) => events.send(IpcChannel.groupMoveProgress, progress),
    publishGroupInfoChanged: (repo) => events.send(IpcChannel.groupInfoChanged, repo, repo),
    pendingModsPathOf: (repo) => syncPathsFor(getServerDir(repo)).pendingMods,
    readLastServerMods: (repo) => readLastServerMods(getServerDir(repo)),
    installedModsDirOf: (repo) => join(syncPathsFor(getServerDir(repo)).game, MODS_FOLDER),
    isSessionActive: () => sessions.isActive || sessions.isCarryingGame,
    isGroupInUse: () => sessions.isActive || sessions.isRemoteHostPresent || sessions.isCarryingGame,
    observeRemoteActivity: (repo) => sessions.observeRemoteActivity(repo),
    resetSyncState: (repo) => resetSyncState(getServerDir(repo)),
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo)),
    backupsDirsOf: async (repo) => [...new Set([backupsDirFor(repo, await readSettings()), defaultBackupsDir(repo)])],
    pauseSession: async () => {
      await sessions.shutdown()
      sessions.detach()
    },
    resumeSession: async () => applyProfile(await profiles.load()),
    trashLocalGroup: async (group) => {
      const settings = await readSettings()
      // First: which games list the server is written in the folder that goes away.
      await unlistGroup(group, [], settings.savesDir).catch((error: unknown) => console.warn('Servidor excluído não tirado do Multijogador', error))
      return trashLocalGroup(group, { settings, prismDir, curseForgeDir })
    },
    radmin: radminNetworks,
    moveLocalGroup: async (from, to) => {
      sessions.detach()
      await moveServerDir(from, to)
      const settings = await readSettings()
      // Its backups in the chosen folder go by the group's name too.
      if (settings.backupsDir && (await pathExists(backupsDirFor(from, settings)))) {
        await moveFolder(backupsDirFor(from, settings), backupsDirFor(to, settings)).catch((error: unknown) => console.warn('Backups não renomeados', error))
      }
      // A game left open in Prism locks its folder, which must not undo the rename.
      await renamePrismInstance(prismDir, from, to).catch((error: unknown) => console.warn('Instância do Prism não renomeada', error))
      await renameCurseForgeInstance(curseForgeDir, from, to).catch((error: unknown) => console.warn('Perfil do CurseForge não renomeado', error))
    }
  })

  const updater = app.isPackaged ? {
    dir: join(process.env['LOCALAPPDATA'] ?? join(app.getPath('home'), 'AppData', 'Local'), UPDATER_CACHE_FOLDER),
    appVersion: app.getVersion()
  } : undefined
  const autoUpdate = new AutoUpdate({
    prepareCache: async () => {
      if (updater) await discardInstalledDuplicate(updater)
    },
    publish: (state) => events.send(IpcChannel.updateState, state),
    // Restarting would also cut a game that reaches its host through the app.
    isHosting: () => sessions.isActive || sessions.isCarryingGame,
    isAppBusy: () => isAnsweringScreen() || isChangingGroup(),
    isWindowOnScreen: () => Boolean(mainWindow?.isVisible() && !mainWindow.isMinimized()),
    isGameRunning: isAnyGameRunning,
    beforeRestart: () => restoreServerList(),
    autoInstallMarkPath: getAutoInstallMarkPath()
  })

  const isChangingGroup = (): boolean => groups.isJoining || groups.mods.isPublishing || groups.isMoving || groups.isDeleting || groups.isCreating

  async function applyProfile(profile: LocalProfile): Promise<void> {
    isBackgroundSyncOn = profile.settings.isAutoSyncEnabled
    for (const gone of findGoneGroups(knownGroups, profile.groups)) {
      listGroupServer
        .forget(gone, () => unlistGroup(gone, profile.groups, profile.settings.savesDir))
        .catch((error: unknown) => console.warn('Servidor antigo não tirado do Multijogador', error))
    }
    knownGroups = profile.groups
    if (!isWindowStarted) return
    const group = findActiveGroup(profile)
    const credentials = group && (await accounts.loadCredentialsFor(group))
    await sessions.restoreAvailability(profile.groups)
    if (profile !== await profiles.load()) return
    groups.applyProfile(profile, credentials)
    // A session would take the group's lock while the move holds it, both being this account's, and hold back the mods of a new one.
    const isClosed = groups.isMoving || groups.isDeleting || groups.isCreating || group?.awaitsAccess
    sessions.attach(isClosed ? undefined : membershipOf(profile, credentials))
    events.send(IpcChannel.profile, profile)
  }

  const isAnsweringScreen = registerIpc({
    getWindow: () => mainWindow,
    diagnostics: new ChunkDiagnostics({
      bin: join(lanAgentDir, LAN_ATTACHER, 'bin'),
      reader: join(lanAgentDir, LAN_ATTACHER, 'report'),
      publishRecording: (id) => events.send(IpcChannel.chunkRecording, id),
      logs: getLogsDir()
    }),
    profiles,
    loginFlow,
    googleLogin,
    accounts,
    groups,
    sessions,
    autoUpdate,
    worldLocation,
    hasUnsentWorld: (repo) => hasUnsentWorld(getServerDir(repo)),
    adoptGameNick
  })

  /** The login launch stops first, so two syncs never touch the same world folder. */
  async function startWindow(): Promise<void> {
    if (isWindowStarted) return
    isWindowStarted = true
    loginSync?.abort.abort()
    await loginSync?.done
    Menu.setApplicationMenu(null)
    const placementPath = getWindowPlacementPath()
    const placement = await loadWindowPlacement(placementPath, screen.getPrimaryDisplay().workAreaSize)
    const window = createMainWindow(placement)
    mainWindow = window
    const readPlacement = registerWindowFrame(window, placement.isMaximized, (state) => events.send(IpcChannel.windowState, state))
    window.on('close', () => saveWindowPlacement(placementPath, readPlacement()))
    window.webContents.on('did-finish-load', () => events.replay())
    window.on('focus', () => autoUpdate.checkOnFocus())
    guardClose(window, {
      isHosting: () => sessions.isHostingLocally,
      // A friend's game may be coming through the app, so closing the window only hides it then too.
      isActive: () => sessions.isActive || sessions.isJoinedThroughApp || sessions.isCarryingGame || groups.isMoving || groups.isDeleting || groups.isCreating,
      isSaving: () => groups.isSavingSettings,
      keepsRunningInBackground: () => isBackgroundSyncOn,
      stop: async () => {
        await restoreServerList().catch((error: unknown) => console.warn('Lista do Multijogador não restaurada', error))
        await groups.whenSettingsSaved()
        await groups.cancelGroupMove()
        await sessions.shutdown()
      },
      // Not through `events`, which would replay it on a reload.
      onHidden: () => window.webContents.send(IpcChannel.windowHidden)
    })
    events.send(IpcChannel.joinState, IDLE_JOIN_STATE)
    await killOrphanServer().catch((error) => console.warn('Servidor antigo não encerrado', error))
    beacon.start()
    await adoptGameNick().catch((error) => console.warn('Nick do jogo não detectado', error))
    watchForGameNick()
    const profile = await profiles.load()
    applyLoginItem(profile.settings.opensAtLogin)
    await applyProfile(profile)
    watchConnectivity(() => sessions.wakeSync())
    await worldLocation.findSavesDir().catch((error) => console.warn('Pasta do Minecraft não detectada', error))
    autoUpdate.start()
    const isGroupReachable = async (): Promise<boolean> => {
      const profile = await profiles.load()
      return accountOf(profile, findActiveGroup(profile)) !== undefined
    }
    const refreshSettings = async (): Promise<void> => {
      await groups.refreshGroupSettings().catch((error) => console.warn('Configuração do servidor não atualizada', error))
      if (!(await isGroupReachable())) return
      await groups.mods.separateSwallowedMods().catch((error) => console.warn('Mods adicionados não separados do pack', error))
    }
    const sendPendingMods = async (): Promise<void> => {
      if (!(await isGroupReachable())) return
      if (await groups.mods.sendPendingMods()) sessions.wakeSync()
    }
    setInterval(() => void sendPendingMods().catch((error: unknown) => console.warn('Mods pendentes não enviados', error)), PENDING_MODS_RETRY_MS)
    setInterval(() => void cleanWhenIdle(), CLEANUP_CHECK_MS)
    // A role the owner gives shows up without reopening the app.
    setInterval(() => void refreshSettings(), GROUP_SETTINGS_REFRESH_MS)
    await refreshSettings()
  }

  let isCleaning = false
  let cleanedAt = 0
  const isBusyForCleanup = (): boolean =>
    sessions.isActive || sessions.isCarryingGame || sessions.isJoinedThroughApp || isChangingGroup() || isAnsweringScreen()

  /** What the app made and no longer needs goes, in the background and only while nothing is going on. */
  async function cleanWhenIdle(): Promise<void> {
    if (isCleaning || Date.now() - cleanedAt < CLEANUP_INTERVAL_MS || isBusyForCleanup()) return
    isCleaning = true
    try {
      if (await isAnyGameRunning()) return
      const profile = await profiles.load()
      const needs = await readRuntimeNeeds(profile.groups, (group) => accounts.loadCredentialsFor(group), AbortSignal.timeout(CLEANUP_READ_TIMEOUT_MS))
      const owned = await Promise.all(
        profile.groups.map(async (group) => {
          const serverDir = getServerDir(group)
          const paths = syncPathsFor(serverDir)
          const launcherDirs = [await findPrismGameDir(prismDir, group), await findCurseForgeGameDir(curseForgeDir, group)].filter((dir): dir is string => Boolean(dir))
          return { serverDir, paths, launcherDirs }
        })
      )
      if (await isAnyGameRunning()) return
      const removed = await cleanApp({
        runtimeDir: getRuntimeDir(),
        needs,
        lanAgentCopy: await lanAgentCopyName(join(lanAgentDir, LAN_AGENT_JAR)).catch(() => undefined),
        relayModFile: RELAY_MOD_FILE,
        updater: autoUpdate.isWorking ? undefined : updater,
        logsDir: getLogsDir(),
        userDataDir: app.getPath('userData'),
        modsDirs: owned.flatMap(({ serverDir, paths, launcherDirs }) => [serverDir, paths.game, ...launcherDirs].map((dir) => join(dir, MODS_FOLDER))),
        stateDirs: owned.map(({ paths }) => dirname(paths.game)),
        gameDirs: owned.flatMap(({ paths, launcherDirs }) => [paths.game, ...launcherDirs]),
        tempDir: app.getPath('temp'),
        isBusy: () => isBusyForCleanup() || autoUpdate.isWorking
      })
      cleanedAt = Date.now()
      if (removed.length > 0) console.log('Sobras do app apagadas', removed)
    } catch (error) {
      console.warn('Limpeza das sobras do app interrompida', error)
    } finally {
      isCleaning = false
    }
  }

  /** Nobody is asked for the nick: on a PC that never ran the game it shows up with the first one. */
  function watchForGameNick(): void {
    const search = setInterval(() => {
      profiles
        .load()
        .then(({ playerName }) => (playerName ? clearInterval(search) : adoptGameNick()))
        .catch((error: unknown) => console.warn('Nick do jogo não detectado', error))
    }, GAME_NICK_RETRY_MS)
  }

  /** The name the game uses wins over a saved one, so the skin and the in-game marks match. */
  async function adoptGameNick(): Promise<void> {
    const { playerName, settings } = await profiles.load()
    const launcherDirs = (await listLauncherModFolders()).map((modsFolder) => dirname(modsFolder))
    const extraGameDirs = [...(settings.savesDir ? [dirname(settings.savesDir)] : []), ...launcherDirs]
    const detected = await detectPlayerName(app.getPath('appData'), extraGameDirs)
    if (detected && detected !== playerName) await profiles.update((profile) => ({ ...profile, playerName: detected }))
  }

  /** Windows sign-in: no window, tray or LAN beacon; one pass over every group, then the process exits. */
  async function syncAtLoginThenQuit(): Promise<void> {
    const abort = new AbortController()
    const done = syncAllGroupsOnce({ profiles, accounts, worldLocation }, abort.signal).catch((error: unknown) => {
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
