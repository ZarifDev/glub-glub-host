import type { CommandAccess } from './command-access'
import type { NewWorld } from './new-world'
import type { DedicatedProperties } from './server-properties'
import type { HostedActivity, ServerActivity } from './session-phases'

export interface WorldRepo {
  owner: string
  name: string
}

/** Where a group is kept, which is also which account reaches it. */
export type StorageKind = 'github' | 'google-drive'

export interface StoredRepo extends WorldRepo {
  /** Set only when the group is kept in Google Drive; without it, owner and name are a GitHub repository. */
  driveFolderId?: string
}

export interface GroupActivity {
  repo: WorldRepo
  activity?: HostedActivity
  hostLogin?: string
  loginsInGame: string[]
}

export interface Group extends StoredRepo {
  radminNetwork: string
  radminPassword: string
  /** Folder name inside the saves folder, chosen the first time the world is needed on this PC. */
  worldFolder?: string
  /** Mirrors the group settings, so the world is looked for in the right place before the storage answers. */
  hasMods?: boolean
  /** Mirrors the group settings. */
  operators?: string[]
  /** Owner's PC only: the modpack folder the published mods come from, kept in step with it. */
  modsSource?: ModsSource
  /** Owner's PC only: a copy to another place that did not finish, taken up again on the next try. */
  moveTarget?: StoredRepo
  /** Where the group was kept before, oldest first. */
  movedFrom?: StoredRepo[]
  /** The group moved to where this account was not let in yet. */
  awaitsAccess?: boolean
  /** Shared in the place the group left, so what was played under an earlier nick is still found. */
  previousNicks?: string[]
}

export type ModLoader = 'forge' | 'neoforge' | 'fabric' | 'quilt'

export type ModsSource = FolderModsSource | CurseForgeModsSource

export interface FolderModsSource {
  kind: 'folder'
  folder: string
  loader: ModLoader
  /** What the folder looked like when it was last published. */
  signature: string
}

export interface ModsUpdate {
  version: string
}

export interface CurseForgeModsSource {
  kind: 'curseforge'
  slug: string
  /** The pack version the group has. */
  fileId: number
}

export interface ModDownload {
  sha1: string
  size: number
  url: string
}

export interface ModFile extends ModDownload {
  name: string
  isClientOnly: boolean
  /** Put in by the owner on top of the pack; kept when the pack updates. */
  isAdded?: boolean
  /** Marked by the owner: every player gets it, the server does not. */
  isGameOnly?: boolean
  /** The name the mod gives itself. */
  title?: string
  /** A library that came only because an added mod needs it. */
  isDependency?: boolean
}

export interface ModPack {
  /** The pack's name and version, as the launcher or CurseForge calls it. */
  name?: string
  loader: ModLoader
  loaderVersion: string
  files: ModFile[]
  /** Zip of the settings and script folders that go with the mods, whole as it was when it was made. */
  extras?: ModDownload
  /** What is in the zip and what changed since, by content. Missing on packs sent by an older version, which only know the zip. */
  extrasIndex?: ModDownload
  /** Zip of only what changed since. */
  extrasPatch?: ModDownload
}

export interface GroupSettings {
  mods?: ModPack
  minecraftVersion: string
  radminNetwork: string
  radminPassword: string
  /** Same on every host, or player UUIDs (inventories) change between hosts. Missing means true. */
  isOnlineMode?: boolean
  /** Logins the owner lets change mods, version and world, in lower case. */
  operators?: string[]
  serverOptions?: ServerOptions
}

/** What the group chose for its server, the same whoever hosts. */
export interface ServerOptions {
  isPvpAllowed: boolean
  /** In chunks. */
  viewDistance: number
  simulationDistance: number
  /** Saved once the group picks distances. Without it, 7 and 4 were the old default, not a choice. */
  areDistancesChosen?: boolean
  /** Only what the group chose. LAN takes from it what a dedicated server is not alone in having. */
  chosenProperties?: Partial<DedicatedProperties>
  /** For the first time the server opens with no world. */
  newWorld?: NewWorld
  /** These two also hold for a dedicated server: the names are the ones groups already have saved. */
  isLanSimulationAdaptive?: boolean
  isLanTerrainPrefetchEnabled?: boolean
  /** Spare ways to the host, switched to without anyone noticing. Off, friends come by Radmin only. */
  isAutoSwitchEnabled: boolean
}

/** A dedicated server, or the host's own game opening the world to LAN. */
export type HostingMode = 'server' | 'lan'

export type MinecraftLauncher = 'prism' | 'curseforge' | 'minecraft'

export interface LauncherShortcut {
  launcher: MinecraftLauncher
  iconUrl?: string
}

export interface HostLock {
  login: string
  playerName: string
  radminIp: string
  /** Public relay of the running server, for whoever has a bad route on Radmin. */
  relayAddress?: string
  /** The host takes friends through its bridge; without this they are passed straight to the server. */
  hasBridge?: boolean
  /** This host closes the server when the owner or an operator asks through the lock. */
  acceptsClose?: boolean
  /** Login of who asked. */
  closeRequestedBy?: string
  /** Second way to the host through a third party; the key is this hosting's and encrypts that path. */
  tunnel?: { host: string; port: number; key: string }
  heartbeatAt: string
  hasUnsentWorld: boolean
  /** Missing on locks written by older versions. */
  startedAt?: string
  /** Invite code of where the group is kept now; this place is closed for good. */
  movedTo?: string
}

export interface StorageAccount {
  /** The GitHub login, or the e-mail of a Google account. */
  login: string
  avatarUrl: string
}

export interface DeviceLogin {
  userCode: string
  verificationUri: string
  expiresAt: string
}

export interface PendingMod {
  path: string
  name: string
  /** Why the last try to send it failed. */
  error?: string
}

export interface NearbyGroup {
  repo: StoredRepo
  radminNetwork: string
  announcedBy: string
  isOwnerOnline: boolean
}

export interface JoinRequest {
  login: string
  playerName: string
}

export type JoinPhase = 'idle' | 'waiting' | 'accepted' | 'declined'

/** Why a waiting request has no answer yet, most blocking first. */
export type JoinWaitReason = 'storage-unreachable' | 'radmin-unavailable' | 'radmin-not-joined' | 'owner-offline'

export interface JoinState {
  phase: JoinPhase
  repo?: StoredRepo
  waitReason?: JoinWaitReason
  /** From the invite, to join by hand when the app could not. */
  network?: { name: string; password: string }
}

export type UpdatePhase = 'none' | 'downloading' | 'ready'

export interface UpdateState {
  phase: UpdatePhase
  version?: string
}

export type CheckId = 'radmin' | 'minecraft' | 'internet'
export type CheckState = 'ok' | 'missing'
export type RecoveryAction = 'retry' | 'open-radmin' | 'install-radmin' | 'login' | 'choose-minecraft-folder'

export interface CheckItem {
  id: CheckId
  state: CheckState
  detail?: string
  recovery?: RecoveryAction
}

export type SessionPhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'starting'
  | 'hosting'
  | 'remote-host'
  | 'saving'
  | 'stopping'
  | 'error'

export interface TransferProgress {
  doneBytes: number
  totalBytes: number
}

export type ServerAvailability = 'open' | 'closed'

export interface KnownServerState {
  availability: ServerAvailability
  closeAction?: 'close' | 'closing'
}

export interface SessionStatus {
  repo?: WorldRepo
  phase: SessionPhase
  message?: string
  progress?: TransferProgress
  isBackingUp?: boolean
  host?: HostLock
  players: string[]
  /** Members by login who are in the game now, matched by connection address because game names differ from logins. */
  loginsInGame: string[]
  /** The host's address that answers this PC best. */
  hostAddress?: string
  isHostReachable?: boolean
  isHostStarting?: boolean
  /** Everything is ready and the world opens as soon as the player enters it in the game. */
  isWaitingForPlayer?: boolean
  /** The host closed the game: its window is gone, but the server in it goes on. */
  isGameHidden?: boolean
  advertisedActivity?: HostedActivity
  /** Nobody knows yet whether someone is already hosting, so there is nothing to offer. */
  isLookingForHost?: boolean
  isHostStatusUnavailable?: boolean
  lastKnownAvailability?: ServerAvailability
  lastKnownCloseAction?: KnownServerState['closeAction']
  lastKnownAddress?: string
  recovery?: RecoveryAction
}

export type SyncPhase =
  | 'checking'
  | 'up-to-date'
  | 'downloading'
  | 'uploading'
  | 'waiting-world-closed'
  | 'waiting-host'
  | 'retrying'
  | 'conflict-saved'
  | 'disabled'

export interface LastUpload {
  at: string
  by: string
}

export interface SyncStatus {
  repo?: WorldRepo
  isRefreshing?: boolean
  phase: SyncPhase
  progress?: TransferProgress
  message?: string
  retryAt?: string
  lastUpload?: LastUpload
  worldBytes?: number
}

export interface LocalSettings {
  savesDir?: string
  backupLimit: number
  /** Chosen by the player for the local backups. */
  backupsDir?: string
  isAutoSyncEnabled: boolean
  opensAtLogin: boolean
  /** Snapshot pace while hosting and remote check pace while stopped. */
  syncIntervalMinutes: number
  /** For a dedicated server on this PC. Without it, the app takes a share of what the PC has. */
  serverMemoryMb?: number
}

export type PhotoSource = 'skin' | 'github' | 'custom'

/** Without either field the Minecraft skin is shown. */
export interface Picture {
  photo?: string
  isGitHubPhoto?: boolean
}

export interface LocalProfile {
  playerName: string
  /** Image chosen in the app, kept while another source is in use. */
  photo?: string
  photoSource?: PhotoSource
  /** The game skin chosen in the app, shared with the group. */
  skin?: string
  /** The GitHub one. */
  account?: StorageAccount
  driveAccount?: StorageAccount
  groups: Group[]
  activeGroup?: WorldRepo
  settings: LocalSettings
  /** Drive folders this person left or turned down: being let in there has no invitation to refuse. */
  declinedDriveFolderIds?: string[]
}

export interface GroupMember {
  login: string
  isOwner: boolean
  isOperator: boolean
  commandAccess: CommandAccess
  isOnline: boolean
  /** Nickname the member's app announces on the Radmin network; it is what the game shows, and it can differ from the login. */
  playerName?: string
  photo?: string
  isGitHubPhoto?: boolean
}

/** This PC's, in MB. */
export interface ServerMemory {
  total: number
  automatic: number
}

export interface GroupInfo {
  loader?: ModLoader
  minecraftVersion: string
  isOnlineMode: boolean
  serverOptions: ServerOptions
  /** What a dedicated server opens with on this PC. */
  dedicatedProperties: DedicatedProperties
  /** `count` is the pack's own mods; the ones added one by one are listed apart. */
  mods?: { name?: string; count: number; isPackGameOnly: boolean; added: { name: string; fileName: string; sha1: string; isGameOnly: boolean }[] }
  owner: string
}

/** What a modpack was made for, as far as its folder or zip says. */
export interface PackTarget {
  minecraftVersion?: string
  loader?: ModLoader
}

export interface InstalledPack {
  folder: string
  name: string
}

export interface PcMod {
  path: string
  name: string
  fileName: string
}

export type BackupLocation = 'local' | 'cloud'

export interface BackupEntry {
  name: string
  location: BackupLocation
  createdAt?: string
  bytes: number
}

export interface RuntimePaths {
  javaExecutable: string
  /** What starts the server: its jar, or the argument file of a mod loader. */
  launchArgs: string[]
}

export interface CreateGroupRequest {
  storage: StorageKind
  name: string
  minecraftVersion: string
  isOnlineMode: boolean
  serverOptions: ServerOptions
  radminNetwork: string
  radminPassword: string
  importWorldFrom?: string
  /** Let in as soon as the group exists. */
  invitedLogins: string[]
  /** Folders of modpacks, zips and jars, in the order they go up. */
  mods: Pick<PendingMod, 'path' | 'name'>[]
  /** The version is the one a modpack needs, and not the one of the imported world. */
  isVersionOfPack: boolean
}

export interface GroupDeletion {
  /** False for a sign-in from before this permission was asked for; nothing was touched. */
  isAllowed: boolean
  /** What could not be deleted and is left for the person. */
  leftover?: string
}

export type GroupFolder = 'world' | 'backups'

export type WindowResizeEdge = 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface WindowState {
  isMaximized: boolean
}

export interface GlubGlubHostApi {
  getProfile(): Promise<LocalProfile>
  choosePhoto(): Promise<void>
  chooseSkin(): Promise<void>
  removeSkin(): Promise<void>
  setPhotoSource(source: PhotoSource): Promise<void>
  startLogin(): Promise<DeviceLogin>
  finishLogin(): Promise<StorageAccount>
  /** Opens the browser and answers once the person is back from it. */
  signInWithGoogle(): Promise<void>
  cancelLogin(): Promise<void>
  /** Without a kind, the account that reaches the group in use. */
  logout(kind?: StorageKind): Promise<void>
  listMinecraftVersions(): Promise<string[]>
  /** Answers with the logins that could not be invited. */
  createGroup(request: CreateGroupRequest): Promise<string[]>
  /**
   * Copies the group to the other storage and moves everyone there. The old one keeps what it had, unless it is to be
   * erased, and then only the way to the new place stays. Answers with what was left undone.
   */
  moveGroup(repo: WorldRepo, storage: StorageKind, isOldErased: boolean): Promise<string | undefined>
  cancelGroupMove(): Promise<void>
  requestJoin(repo: StoredRepo): Promise<void>
  requestJoinWithCode(inviteCode: string): Promise<void>
  /** Of the group in use, unless another is given. */
  readInviteCode(repo?: WorldRepo): Promise<string>
  cancelJoin(): Promise<void>
  answerJoinRequest(login: string, isAccepted: boolean): Promise<void>
  switchGroup(repo: WorldRepo): Promise<void>
  leaveGroup(repo: WorldRepo): Promise<void>
  /** Owner only: the storage, the network and what this PC has of the group. */
  deleteGroup(repo: WorldRepo): Promise<GroupDeletion>
  renameGroup(repo: WorldRepo, name: string): Promise<void>
  removeMember(repo: WorldRepo, login: string): Promise<void>
  /** Lets someone in who did not ask; they get an e-mail and see it in the app. */
  inviteMember(repo: WorldRepo, login: string): Promise<void>
  /** Invited and not in yet. */
  listInvitedLogins(repo: WorldRepo): Promise<string[]>
  /** Groups that let this account in without it having asked. */
  listReceivedInvites(): Promise<StoredRepo[]>
  declineInvite(repo: StoredRepo): Promise<void>
  replaceWorld(repo: WorldRepo, folder: string): Promise<void>
  /** The next one is made with these choices. */
  deleteWorld(repo: WorldRepo, newWorld: NewWorld): Promise<void>
  publishMods(folder: string): Promise<void>
  /** Undefined when the group already has what its source offers. */
  checkModsUpdate(): Promise<ModsUpdate | undefined>
  updateMods(): Promise<void>
  removePack(): Promise<void>
  /** Modpacks the launchers have installed on this PC. */
  listInstalledPacks(): Promise<InstalledPack[]>
  /** Of a modpack's folder or zip. */
  readPackTarget(path: string): Promise<PackTarget>
  /** Mods on this PC the group could add: same loader and Minecraft, outside the pack. */
  listPcMods(): Promise<PcMod[]>
  /** Jars or modpack zips; empty when the dialog is cancelled. */
  pickModFiles(): Promise<string[]>
  /** With the server open the files wait, listed as pending, and go up when it closes. */
  addMods(paths: string[]): Promise<void>
  listPendingMods(): Promise<PendingMod[]>
  removePendingMod(path: string): Promise<void>
  removeAddedMod(sha1: string): Promise<void>
  setModGameOnly(repo: WorldRepo, sha1: string, isGameOnly: boolean): Promise<void>
  setPackGameOnly(repo: WorldRepo, isGameOnly: boolean): Promise<void>
  /** Without a repo, the active group. */
  listMembers(repo?: WorldRepo): Promise<GroupMember[]>
  getGroupInfo(repo?: WorldRepo): Promise<GroupInfo>
  getGroupActivity(repo: WorldRepo): Promise<ServerActivity>
  joinRadmin(): Promise<void>
  updateRadmin(repo: WorldRepo, network: string, password: string): Promise<void>
  setOperator(repo: WorldRepo, login: string, isOperator: boolean): Promise<void>
  setCommandAccess(repo: WorldRepo, login: string, access: CommandAccess): Promise<void>
  /** Takes the member out of the game this PC hosts; they may come back. */
  kickMember(repo: WorldRepo, login: string): Promise<void>
  setMinecraftVersion(repo: WorldRepo, version: string): Promise<void>
  setOnlineMode(repo: WorldRepo, isOnlineMode: boolean): Promise<void>
  setServerOptions(repo: WorldRepo, options: ServerOptions): Promise<void>
  listBackups(): Promise<BackupEntry[]>
  deleteLocalBackup(repo: WorldRepo, name: string): Promise<void>
  cancelTransfer(): Promise<void>
  setAutoSync(isEnabled: boolean): Promise<void>
  setOpensAtLogin(opensAtLogin: boolean): Promise<void>
  setSyncInterval(minutes: number): Promise<void>
  getAppVersion(): Promise<string>
  checkForUpdate(): Promise<boolean>
  openLogsFolder(): Promise<void>
  runChecks(): Promise<CheckItem[]>
  listLauncherShortcuts(): Promise<LauncherShortcut[]>
  /** Brings back the window of the game that hosts. */
  returnToGame(repo: WorldRepo): Promise<void>
  /** Starts the group's pack too, in a launcher that takes such a request. */
  openLauncher(launcher: MinecraftLauncher): Promise<void>
  play(repo: WorldRepo, mode?: HostingMode): Promise<void>
  markStall(id: string): Promise<number>
  onChunkRecording(listener: (id: string | undefined) => void): () => void
  diagnoseChunks(repo: WorldRepo): Promise<string>
  stop(repo: WorldRepo): Promise<void>
  /** Asks whoever hosts to close the server; only the owner and operators are obeyed. */
  closeRemoteServer(repo: WorldRepo, host: Pick<HostLock, 'login' | 'startedAt'>): Promise<void>
  installUpdate(): Promise<void>
  openRadmin(): Promise<void>
  installRadmin(): Promise<void>
  openExternal(url: string): Promise<void>
  pickWorldFolder(): Promise<string | undefined>
  pickMinecraftFolder(): Promise<void>
  setBackupLimit(limit: number): Promise<void>
  getServerMemory(): Promise<ServerMemory>
  /** Without a value, back to automatic. */
  setServerMemory(memoryMb?: number): Promise<void>
  pickBackupsFolder(): Promise<void>
  resetBackupsFolder(): Promise<void>
  openGroupFolder(folder: GroupFolder): Promise<void>
  readClipboard(): Promise<string>
  copyText(text: string): Promise<void>
  minimizeWindow(): Promise<void>
  toggleMaximizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  startWindowResize(edge: WindowResizeEdge): Promise<void>
  stopWindowResize(): Promise<void>
  onProfile(listener: (profile: LocalProfile) => void): () => void
  onStatus(listener: (status: SessionStatus) => void): () => void
  onSyncStatus(listener: (status: SyncStatus) => void): () => void
  onNearbyGroups(listener: (groups: NearbyGroup[]) => void): () => void
  /** Changes whenever who is online may have. */
  onPresence(listener: (presence: string) => void): () => void
  onGroupActivity(listener: (groups: GroupActivity[]) => void): () => void
  /** The app changed a group's settings, possibly on its own, so what a screen holds is old. */
  onGroupInfoChanged(listener: (repo: WorldRepo) => void): () => void
  onJoinState(listener: (state: JoinState) => void): () => void
  onJoinRequests(listener: (requests: JoinRequest[]) => void): () => void
  onUpdate(listener: (state: UpdateState) => void): () => void
  cancelModUpload(id: string): Promise<void>
  onModUpload(listener: (id: string | undefined) => void): () => void
  onModsProgress(listener: (progress: TransferProgress | undefined) => void): () => void
  /** Undefined while the group is not being moved. */
  onGroupMoveProgress(listener: (progress: TransferProgress | undefined) => void): () => void
  onWindowState(listener: (state: WindowState) => void): () => void
  /** The window was closed while the app stays in the tray. */
  onWindowHidden(listener: () => void): () => void
}
