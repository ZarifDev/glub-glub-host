export interface WorldRepo {
  owner: string
  name: string
}

export interface Group extends WorldRepo {
  radminNetwork: string
  radminPassword: string
  /** Folder name inside the saves folder, chosen the first time the world is needed on this PC. */
  worldFolder?: string
}

export interface GroupSettings {
  minecraftVersion: string
  radminNetwork: string
  radminPassword: string
}

export interface HostLock {
  login: string
  playerName: string
  radminIp: string
  heartbeatAt: string
  hasUnsentWorld: boolean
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

export interface JoinState {
  phase: JoinPhase
  repo?: WorldRepo
  isOwnerOnline?: boolean
}

export type UpdatePhase = 'none' | 'downloading' | 'ready'

export interface UpdateState {
  phase: UpdatePhase
  version?: string
}

export type CheckId = 'radmin' | 'internet'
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
  isHostReachable?: boolean
  recovery?: RecoveryAction
}

export interface LocalSettings {
  savesDir?: string
  backupLimit: number
}

export interface LocalProfile {
  playerName: string
  hasAcceptedEula: boolean
  account?: GitHubAccount
  groups: Group[]
  activeGroup?: WorldRepo
  settings: LocalSettings
}

export interface GroupMember {
  login: string
  isOwner: boolean
}

export interface GroupInfo {
  minecraftVersion: string
  owner: string
}

export interface RuntimePaths {
  javaExecutable: string
  serverJar: string
}

export interface CreateGroupRequest {
  repo: WorldRepoChoice
  minecraftVersion: string
  radminNetwork: string
  radminPassword: string
  importWorldFrom?: string
}

export type GroupFolder = 'world' | 'backups'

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
  cancelJoin(): Promise<void>
  answerJoinRequest(login: string, isAccepted: boolean): Promise<void>
  switchGroup(repo: WorldRepo): Promise<void>
  leaveGroup(): Promise<void>
  renameGroup(name: string): Promise<void>
  removeMember(login: string): Promise<void>
  replaceWorld(folder: string): Promise<void>
  deleteWorld(): Promise<void>
  listMembers(): Promise<GroupMember[]>
  getGroupInfo(): Promise<GroupInfo>
  updateRadmin(network: string, password: string): Promise<void>
  runChecks(): Promise<CheckItem[]>
  play(): Promise<void>
  stop(): Promise<void>
  installUpdate(): Promise<void>
  openRadmin(): Promise<void>
  openExternal(url: string): Promise<void>
  pickWorldFolder(): Promise<string | undefined>
  pickMinecraftFolder(): Promise<void>
  setBackupLimit(limit: number): Promise<void>
  openGroupFolder(folder: GroupFolder): Promise<void>
  readClipboard(): Promise<string>
  copyText(text: string): Promise<void>
  onProfile(listener: (profile: LocalProfile) => void): () => void
  onStatus(listener: (status: SessionStatus) => void): () => void
  onNearbyGroups(listener: (groups: NearbyGroup[]) => void): () => void
  onJoinState(listener: (state: JoinState) => void): () => void
  onJoinRequests(listener: (requests: JoinRequest[]) => void): () => void
  onUpdate(listener: (state: UpdateState) => void): () => void
}
