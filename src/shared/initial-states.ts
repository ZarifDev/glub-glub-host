import type { JoinState, LocalProfile, LocalSettings, ServerOptions, SessionStatus, SyncStatus, UpdateState, WindowState } from './contract'

export const MIN_BACKUP_LIMIT = 1
export const MAX_BACKUP_LIMIT = 10
export const MS_PER_MINUTE = 60_000
export const MIN_SYNC_INTERVAL_MINUTES = 1
export const MAX_SYNC_INTERVAL_MINUTES = 30
export const MIN_CHUNK_DISTANCE = 4
export const MAX_CHUNK_DISTANCE = 16
const LEGACY_DEFAULT_DISTANCES = { viewDistance: 7, simulationDistance: 4 }
// Entities in a visible chunk outside simulation stand still.
const DEFAULT_DISTANCES = { viewDistance: 7, simulationDistance: 7 }
export const DEFAULT_SERVER_OPTIONS: ServerOptions = { difficulty: 'easy', isPvpAllowed: true, ...DEFAULT_DISTANCES, isAutoSwitchEnabled: true }

/** Older versions saved their default, which then looks like a choice. */
export function withoutLegacyDistances(options: ServerOptions): ServerOptions {
  const isLegacyDefault =
    !options.areDistancesChosen &&
    options.viewDistance === LEGACY_DEFAULT_DISTANCES.viewDistance &&
    options.simulationDistance === LEGACY_DEFAULT_DISTANCES.simulationDistance
  return isLegacyDefault ? { ...options, ...DEFAULT_DISTANCES } : options
}

/** Groups saved by an older version say nothing, which means on. */
export const isAutoSwitchOn = (options: Partial<ServerOptions> | undefined): boolean => options?.isAutoSwitchEnabled !== false
export const DEFAULT_SETTINGS: LocalSettings = { backupLimit: MIN_BACKUP_LIMIT, isAutoSyncEnabled: false, opensAtLogin: true, syncIntervalMinutes: 2 }
export const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false, groups: [], settings: DEFAULT_SETTINGS }
export const IDLE_SESSION_STATUS: SessionStatus = { phase: 'idle', players: [], loginsInGame: [] }
export const LOOKING_SESSION_STATUS: SessionStatus = { ...IDLE_SESSION_STATUS, isLookingForHost: true }
export const IDLE_JOIN_STATE: JoinState = { phase: 'idle' }
export const CHECKING_SYNC_STATUS: SyncStatus = { phase: 'checking' }
export const NO_UPDATE_STATE: UpdateState = { phase: 'none' }
export const RESTORED_WINDOW_STATE: WindowState = { isMaximized: false }
