export interface GroupInvite {
  owner: string
  repo: string
  radminNetwork: string
  radminPassword: string
}

export interface HostLock {
  playerName: string
  radminIp: string
  heartbeatAt: string
}

export interface GroupSettings {
  minecraftVersion: string
  memoryMb: number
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

export interface WorldRepo {
  owner: string
  name: string
}

export type WorldRepoChoice = { mode: 'new'; name: string } | { mode: 'existing'; repo: WorldRepo }

export interface NearbyGroup {
  invite: GroupInvite
  announcedBy: string
  isOwnerOnline: boolean
}

export interface JoinRequest {
  login: string
  playerName: string
}

export type JoinPhase = 'idle' | 'waiting' | 'accepted' | 'declined' | 'error'

export interface JoinState {
  phase: JoinPhase
  group?: WorldRepo
  message?: string
}

export type UpdatePhase = 'none' | 'downloading' | 'ready'

export interface UpdateState {
  phase: UpdatePhase
  version?: string
}

export type CheckId = 'radmin' | 'java' | 'group' | 'server'
export type CheckState = 'ok' | 'missing' | 'working' | 'error'

export interface CheckItem {
  id: CheckId
  state: CheckState
  detail?: string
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
}

export interface LocalProfile {
  playerName: string
  hasAcceptedEula: boolean
  account?: GitHubAccount
  invite?: GroupInvite
}

export interface RuntimePaths {
  javaExecutable: string
  serverJar: string
}

export interface CreateGroupRequest {
  repo: WorldRepoChoice
  radminNetwork: string
  radminPassword: string
  settings: GroupSettings
  importWorldFrom?: string
}

export interface MineServerApi {
  getProfile(): Promise<LocalProfile>
  saveProfile(profile: Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>): Promise<void>
  startLogin(): Promise<DeviceLogin>
  finishLogin(): Promise<GitHubAccount>
  logout(): Promise<void>
  listWorldRepos(): Promise<WorldRepo[]>
  createGroup(request: CreateGroupRequest): Promise<string>
  requestJoin(group: GroupInvite): Promise<void>
  requestJoinWithCode(inviteCode: string): Promise<void>
  cancelJoin(): Promise<void>
  answerJoinRequest(login: string, isAccepted: boolean): Promise<void>
  leaveGroup(): Promise<void>
  runChecks(): Promise<CheckItem[]>
  getLatestMinecraftVersion(): Promise<string>
  play(): Promise<void>
  stop(): Promise<void>
  installUpdate(): Promise<void>
  openRadmin(): Promise<void>
  openExternal(url: string): Promise<void>
  pickWorldFolder(): Promise<string | undefined>
  copyText(text: string): Promise<void>
  onStatus(listener: (status: SessionStatus) => void): () => void
  onNearbyGroups(listener: (groups: NearbyGroup[]) => void): () => void
  onJoinState(listener: (state: JoinState) => void): () => void
  onJoinRequests(listener: (requests: JoinRequest[]) => void): () => void
  onUpdate(listener: (state: UpdateState) => void): () => void
}
