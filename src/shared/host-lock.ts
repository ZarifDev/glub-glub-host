import type { HostLock } from './contract'
import { MS_PER_MINUTE } from './initial-states'

const HOST_START_GRACE_MS = 15 * MS_PER_MINUTE

/** Locks taken only to upload a world carry no address: nobody serves there. */
export const NO_SERVER_ADDRESS = ''

/**
 * hasUnsentWorld also stays true on a hosting lock that started with changes owed, so only the missing
 * address says nobody serves and the world is merely being uploaded.
 */
export const isUploadLock = (lock: HostLock): boolean => lock.radminIp === NO_SERVER_ADDRESS

// Versions that do not know the group moved read these as a host who never lets go, so none of them writes there again.
const MOVED_LOGIN = 'grupo mudou'
const MOVED_PLAYER_NAME = 'Atualize o app'
const NEVER_STALE = '9999-12-31T23:59:59.000Z'

export const movedLock = (movedTo: string): HostLock => ({
  login: MOVED_LOGIN,
  playerName: MOVED_PLAYER_NAME,
  radminIp: NO_SERVER_ADDRESS,
  heartbeatAt: NEVER_STALE,
  hasUnsentWorld: true,
  movedTo
})

export function isRecentHostStart(lock: HostLock, now = Date.now()): boolean {
  if (!lock.startedAt) return false
  const elapsed = now - Date.parse(lock.startedAt)
  return Math.abs(elapsed) < HOST_START_GRACE_MS
}
