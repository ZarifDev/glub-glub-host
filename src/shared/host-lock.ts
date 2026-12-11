import type { HostLock } from './contract'

/** Locks taken only to upload a world carry no address: nobody serves there. */
export const NO_SERVER_ADDRESS = ''

/**
 * hasUnsentWorld also stays true on a hosting lock that started with changes owed, so only the missing
 * address says nobody serves and the world is merely being uploaded.
 */
export const isUploadLock = (lock: HostLock): boolean => lock.radminIp === NO_SERVER_ADDRESS
