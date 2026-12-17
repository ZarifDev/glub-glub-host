import type { ServerAvailability, SessionPhase, SessionStatus, SyncPhase } from './contract'
import { isUploadLock } from './host-lock'

/** Phases in which the world is in use, so group, world and folder changes must wait. */
const ACTIVE_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting', 'hosting', 'saving', 'stopping']
const STARTING_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting']
const TRANSFER_SYNC_PHASES: SyncPhase[] = ['downloading', 'uploading']

export const isActivePhase = (phase: SessionPhase): boolean => ACTIVE_PHASES.includes(phase)

type HostLookupStatus = Pick<SessionStatus, 'isLookingForHost' | 'isHostStatusUnavailable'>
export const isHostStatusPending = (status: HostLookupStatus): boolean =>
  Boolean(status.isLookingForHost || status.isHostStatusUnavailable)

export type HostedActivity = 'open' | 'starting' | 'stopping' | 'transferring'
export type ServerActivity = ServerAvailability | HostedActivity | 'unreachable' | 'looking' | 'backup' | 'error'

export function describeHostedActivity(phase: SessionPhase): HostedActivity | undefined {
  if (phase === 'stopping') return 'stopping'
  if (STARTING_PHASES.includes(phase)) return 'starting'
  if (phase === 'saving') return 'transferring'
  if (phase === 'hosting') return 'open'
  return undefined
}

type RemoteActivityStatus = Pick<SessionStatus, 'host' | 'isHostStarting' | 'isHostReachable' | 'advertisedActivity'>

export function describeRemoteActivity(status: RemoteActivityStatus): HostedActivity | 'unreachable' {
  if (status.host && isUploadLock(status.host)) return 'transferring'
  if (status.host?.closeRequestedBy) return 'stopping'
  const advertised = status.advertisedActivity
  if (advertised && advertised !== 'open') return advertised
  if (status.isHostStarting) return 'starting'
  return status.isHostReachable === false ? 'unreachable' : 'open'
}

export function describeServerActivity(
  status: Pick<SessionStatus, 'phase' | 'lastKnownAvailability' | 'isBackingUp' | 'recovery'> & HostLookupStatus & RemoteActivityStatus,
  syncPhase: SyncPhase
): ServerActivity {
  const hosted = describeHostedActivity(status.phase)
  if (status.phase === 'error' || (status.phase === 'saving' && status.recovery)) return 'error'
  if (status.phase === 'downloading') return 'transferring'
  if (hosted === 'stopping' || hosted === 'starting') return hosted
  if (status.isBackingUp) return 'backup'
  if (status.isHostStatusUnavailable) return 'unreachable'
  const remote = status.phase === 'remote-host' ? describeRemoteActivity(status) : undefined
  if (remote && remote !== 'open') return remote
  if (status.isLookingForHost) return remote ?? status.lastKnownAvailability ?? 'looking'
  if (TRANSFER_SYNC_PHASES.includes(syncPhase)) return 'transferring'
  return hosted ?? remote ?? 'closed'
}
