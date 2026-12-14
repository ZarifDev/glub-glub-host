import type { JoinState, LocalProfile, LocalSettings, ServerOptions, SessionStatus, SyncStatus, UpdateState, WindowState } from './contract'

export const MIN_BACKUP_LIMIT = 1
export const MAX_BACKUP_LIMIT = 10
export const MS_PER_MINUTE = 60_000
export const MIN_SYNC_INTERVAL_MINUTES = 1
export const MAX_SYNC_INTERVAL_MINUTES = 30
export const MIN_CHUNK_DISTANCE = 4
export const MAX_CHUNK_DISTANCE = 16
/** Minecraft's own, which a new server starts with. */
export const DEFAULT_SERVER_OPTIONS: ServerOptions = { difficulty: 'easy', isPvpAllowed: true, viewDistance: 10, simulationDistance: 10 }
export const DEFAULT_SETTINGS: LocalSettings = { backupLimit: 4, isAutoSyncEnabled: true, opensAtLogin: true, syncIntervalMinutes: 2 }
export const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false, groups: [], settings: DEFAULT_SETTINGS }
export const IDLE_SESSION_STATUS: SessionStatus = { phase: 'idle', players: [], loginsInGame: [] }
export const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
export const CHECKING_SYNC_STATUS: SyncStatus = { phase: 'checking' }
export const NO_UPDATE_STATE: UpdateState = { phase: 'none' }
export const RESTORED_WINDOW_STATE: WindowState = { isMaximized: false }
