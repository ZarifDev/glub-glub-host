import type { ServerAvailability, SessionPhase, SessionStatus, SyncPhase } from './contract'
import { isUploadLock } from './host-lock'

/** Phases in which the world is in use, so group, world and folder changes must wait. */
const ACTIVE_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting', 'hosting', 'saving', 'stopping']
const STARTING_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting']
const TRANSFER_SYNC_PHASES: SyncPhase[] = ['downloading', 'uploading']

export const isActivePhase = (phase: SessionPhase): boolean => ACTIVE_PHASES.includes(phase)

export type ServerActivity = ServerAvailability | 'starting' | 'stopping' | 'transferring'
export type HostedActivity = Exclude<ServerActivity, 'closed'>

export function describeHostedActivity(phase: SessionPhase): HostedActivity | undefined {
  if (phase === 'stopping') return 'stopping'
  if (STARTING_PHASES.includes(phase)) return 'starting'
  if (phase === 'saving') return 'transferring'
  if (phase === 'hosting') return 'open'
  return undefined
}

export function describeServerActivity(
  status: Pick<SessionStatus, 'phase' | 'host' | 'isHostStarting' | 'isLookingForHost' | 'lastKnownAvailability'>,
  syncPhase: SyncPhase
): ServerActivity {
  const hosted = describeHostedActivity(status.phase)
  if (hosted === 'stopping' || hosted === 'starting') return hosted
  if (status.host?.closeRequestedBy && !isUploadLock(status.host)) return 'stopping'
  if (status.isHostStarting) return 'starting'
  if (status.host && isUploadLock(status.host)) return 'transferring'
  if (TRANSFER_SYNC_PHASES.includes(syncPhase)) return 'transferring'
  if (status.isLookingForHost && status.lastKnownAvailability) return status.lastKnownAvailability
  return hosted ?? (status.phase === 'remote-host' ? 'open' : 'closed')
}
