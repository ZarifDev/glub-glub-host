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

export function isRecentHostStart(lock: HostLock, now = Date.now()): boolean {
  if (!lock.startedAt) return false
  const elapsed = now - Date.parse(lock.startedAt)
  return Math.abs(elapsed) < HOST_START_GRACE_MS
}
