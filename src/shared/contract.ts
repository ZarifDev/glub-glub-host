export interface WorldRepo {
  owner: string
  name: string
}

export interface Group extends WorldRepo {
  radminNetwork: string
  radminPassword: string
  /** Folder name inside the saves folder, chosen the first time the world is needed on this PC. */
  worldFolder?: string
  /** Mirrors the group settings, so the world is looked for in the right place before GitHub answers. */
  hasMods?: boolean
  /** Owner's PC only: the modpack folder the published mods come from, kept in step with it. */
  modsSource?: ModsSource
}

export type ModLoader = 'forge' | 'fabric'

export type ModsSource = FolderModsSource | CurseForgeModsSource

export interface FolderModsSource {
  kind: 'folder'
  folder: string
  loader: ModLoader
  /** What the folder looked like when it was last published. */
  signature: string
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
}

export interface ModPack {
  loader: ModLoader
  loaderVersion: string
  files: ModFile[]
  /** Zip of the settings and script folders that go with the mods. */
  extras?: ModDownload
}

export interface GroupSettings {
  mods?: ModPack
  minecraftVersion: string
  radminNetwork: string
  radminPassword: string
  /** Same on every host, or player UUIDs (inventories) change between hosts. Missing means true. */
  isOnlineMode?: boolean
}

export interface HostLock {
  login: string
  playerName: string
  radminIp: string
  heartbeatAt: string
  hasUnsentWorld: boolean
  /** Missing on locks written by older versions. */
  startedAt?: string
}

export interface GitHubAccount {
  login: string
  avatarUrl: string
}

export interface DeviceLogin {
  userCode: string
  verificationUri: string
  expiresAt: string
}

export type WorldRepoChoice = { mode: 'new'; name: string } | { mode: 'existing'; repo: WorldRepo }

export interface NearbyGroup {
  repo: WorldRepo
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
export type JoinWaitReason = 'github-unreachable' | 'radmin-unavailable' | 'radmin-not-joined' | 'owner-offline'

export interface JoinState {
  phase: JoinPhase
  repo?: WorldRepo
  waitReason?: JoinWaitReason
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

export interface SessionStatus {
  phase: SessionPhase
  message?: string
  progress?: TransferProgress
  host?: HostLock
  players: string[]
  /** Members by login who are in the game now, matched by connection address because game names differ from logins. */
  loginsInGame: string[]
  isHostReachable?: boolean
  isHostStarting?: boolean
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
  phase: SyncPhase
  progress?: TransferProgress
  message?: string
  retryAt?: string
  /** Folder in saves holding the local version kept aside after a conflict. */
  conflictCopy?: string
  lastUpload?: LastUpload
  worldBytes?: number
}

export interface LocalSettings {
  savesDir?: string
  backupLimit: number
  isAutoSyncEnabled: boolean
  opensAtLogin: boolean
  /** Snapshot pace while hosting and remote check pace while stopped. */
  syncIntervalMinutes: number
}

export interface LocalProfile {
  playerName: string
  hasAcceptedEula: boolean
  account?: GitHubAccount
  groups: Group[]
  activeGroup?: WorldRepo
  settings: LocalSettings
}

export type MemberPermission = 'push' | 'admin'

export interface GroupMember {
  login: string
  isOwner: boolean
  permission: MemberPermission
  isOnline: boolean
  /** Nickname the member's app announces on the Radmin network; it is what the game shows, and it can differ from the login. */
  playerName?: string
}

export interface PendingInvite {
  login: string
  createdAt: string
  isExpired: boolean
}

export interface GroupInfo {
  minecraftVersion: string
  isOnlineMode: boolean
  mods?: { loader: ModLoader; count: number }
  owner: string
  /** GitHub only sets collaborator permissions on organization repositories. */
  canChangePermissions: boolean
}

export type BackupLocation = 'local' | 'github'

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
  repo: WorldRepoChoice
  minecraftVersion: string
  radminNetwork: string
  radminPassword: string
  importWorldFrom?: string
}

export type GroupFolder = 'world' | 'backups'

export type WindowResizeEdge = 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface WindowState {
  isMaximized: boolean
}

export interface GlubGlubHostApi {
  getProfile(): Promise<LocalProfile>
  saveProfile(profile: Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>): Promise<void>
  startLogin(): Promise<DeviceLogin>
  finishLogin(): Promise<GitHubAccount>
  cancelLogin(): Promise<void>
  logout(): Promise<void>
  listWorldRepos(): Promise<WorldRepo[]>
  listMinecraftVersions(): Promise<string[]>
  createGroup(request: CreateGroupRequest): Promise<string>
  requestJoin(repo: WorldRepo): Promise<void>
  requestJoinWithCode(inviteCode: string): Promise<void>
  readInviteCode(): Promise<string>
  cancelJoin(): Promise<void>
  answerJoinRequest(login: string, isAccepted: boolean): Promise<void>
  switchGroup(repo: WorldRepo): Promise<void>
  leaveGroup(): Promise<void>
  renameGroup(name: string): Promise<void>
  removeMember(login: string): Promise<void>
  replaceWorld(folder: string): Promise<void>
  deleteWorld(): Promise<void>
  publishMods(folder: string, loader: ModLoader): Promise<void>
  followModpack(link: string): Promise<void>
  removeMods(): Promise<void>
  /** Without a repo, the active group. */
  listMembers(repo?: WorldRepo): Promise<GroupMember[]>
  getGroupInfo(repo?: WorldRepo): Promise<GroupInfo>
  joinRadmin(): Promise<void>
  updateRadmin(network: string, password: string): Promise<void>
  addMember(login: string): Promise<void>
  listInvites(): Promise<PendingInvite[]>
  reinvite(login: string): Promise<void>
  setMemberPermission(login: string, permission: MemberPermission): Promise<void>
  setMinecraftVersion(version: string): Promise<void>
  setOnlineMode(isOnlineMode: boolean): Promise<void>
  listBackups(): Promise<BackupEntry[]>
  deleteLocalBackup(name: string): Promise<void>
  forceReleaseLock(): Promise<void>
  cancelTransfer(): Promise<void>
  setAutoSync(isEnabled: boolean): Promise<void>
  setOpensAtLogin(opensAtLogin: boolean): Promise<void>
  setSyncInterval(minutes: number): Promise<void>
  getAppVersion(): Promise<string>
  checkForUpdate(): Promise<boolean>
  openLogsFolder(): Promise<void>
  runChecks(): Promise<CheckItem[]>
  play(): Promise<void>
  stop(): Promise<void>
  installUpdate(): Promise<void>
  openRadmin(): Promise<void>
  installRadmin(): Promise<void>
  openExternal(url: string): Promise<void>
  pickWorldFolder(): Promise<string | undefined>
  pickMinecraftFolder(): Promise<void>
  setBackupLimit(limit: number): Promise<void>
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
  onJoinState(listener: (state: JoinState) => void): () => void
  onJoinRequests(listener: (requests: JoinRequest[]) => void): () => void
  onUpdate(listener: (state: UpdateState) => void): () => void
  onModsProgress(listener: (progress: TransferProgress | undefined) => void): () => void
  onWindowState(listener: (state: WindowState) => void): () => void
}
