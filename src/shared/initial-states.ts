import type { JoinState, LocalProfile, LocalSettings, SessionStatus, UpdateState } from './contract'

export const MIN_BACKUP_LIMIT = 1
export const MAX_BACKUP_LIMIT = 10
export const DEFAULT_SETTINGS: LocalSettings = { backupLimit: 4 }
export const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false, groups: [], settings: DEFAULT_SETTINGS }
export const IDLE_SESSION_STATUS: SessionStatus = { phase: 'idle', players: [] }
export const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
export const NO_UPDATE_STATE: UpdateState = { phase: 'none' }
