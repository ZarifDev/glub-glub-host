import type { SessionPhase, SyncPhase } from './contract'

/** Phases in which the world is in use, so group, world and folder changes must wait. */
const ACTIVE_PHASES: SessionPhase[] = ['checking', 'downloading', 'starting', 'hosting', 'saving', 'stopping']
const TRANSFER_SESSION_PHASES: SessionPhase[] = ['downloading', 'saving']
const TRANSFER_SYNC_PHASES: SyncPhase[] = ['downloading', 'uploading']

export const isActivePhase = (phase: SessionPhase): boolean => ACTIVE_PHASES.includes(phase)

export type ServerActivity = 'closed' | 'open' | 'transferring'

/** Open means someone, this PC or another, is running the server; a transfer shows over it. */
export function describeServerActivity(sessionPhase: SessionPhase, syncPhase: SyncPhase): ServerActivity {
  if (TRANSFER_SESSION_PHASES.includes(sessionPhase) || TRANSFER_SYNC_PHASES.includes(syncPhase)) return 'transferring'
  return sessionPhase === 'hosting' || sessionPhase === 'remote-host' ? 'open' : 'closed'
}
