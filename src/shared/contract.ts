export interface GroupInvite {
  owner: string
  repo: string
  token: string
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
  invite?: GroupInvite
}

export interface RuntimePaths {
  javaExecutable: string
  serverJar: string
}

export interface CreateGroupRequest {
  invite: GroupInvite
  settings: GroupSettings
  importWorldFrom?: string
}

export interface MineServerApi {
  getProfile(): Promise<LocalProfile>
  saveProfile(profile: Pick<LocalProfile, 'playerName' | 'hasAcceptedEula'>): Promise<void>
  joinGroup(inviteCode: string): Promise<void>
  createGroup(request: CreateGroupRequest): Promise<string>
  leaveGroup(): Promise<void>
  runChecks(): Promise<CheckItem[]>
  play(): Promise<void>
  stop(): Promise<void>
  openRadmin(): Promise<void>
  pickWorldFolder(): Promise<string | undefined>
  copyText(text: string): Promise<void>
  onStatus(listener: (status: SessionStatus) => void): () => void
}
