import type { Group, StoredRepo } from '../../shared/contract'
import { isUploadLock, NO_SERVER_ADDRESS } from '../../shared/host-lock'
import { assertHead } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import type { ModAccess } from '../mods/install-mods'
import { createGroupLease, readLock } from '../session/host-lease'
import type { ProgressListener } from '../setup/download-file'
import { copyGroup } from './copy-group'
import { encodeInvite } from './invite-code'
import { WORLD_BRANCH } from './repo-layout'

const GROUP_IN_USE_MESSAGE = 'Servidor em uso'
const LEASE_LOST_MESSAGE = 'Outro jogador assumiu a trava'

export interface GroupMoveRequest {
  group: Group
  credentials: StorageCredentials
  login: string
  playerName: string
  to: ModAccess
  onProgress: ProgressListener
  signal: AbortSignal
}

/**
 * Copies the group and only then closes the old place, which keeps everything it had. Held by the group's own lock
 * from start to end, so nobody plays meanwhile, and a cut at any point leaves the group where it was.
 */
export async function moveGroup({ group, credentials, login, playerName, to, onProgress, signal }: GroupMoveRequest): Promise<Group> {
  const source = openGroupStorage(group, credentials)
  const found = (await readLock(source))?.lock
  // Even a stale one may be of a host that still has a world to send. An earlier try of this move is the exception.
  const isEarlierTry = found && group.moveTarget && isUploadLock(found) && !found.hasUnsentWorld && found.login === login
  if (found && !isEarlierTry) throw new Error(GROUP_IN_USE_MESSAGE)
  const lease = createGroupLease(source, login)
  const claim = await lease.claim({ playerName, radminIp: NO_SERVER_ADDRESS, hasUnsentWorld: false })
  if (claim.kind === 'taken') throw new Error(GROUP_IN_USE_MESSAGE)
  const { startedAt } = lease.heldLock!
  const leaseLost = new AbortController()
  lease.startHeartbeat(() => leaseLost.abort(new Error(LEASE_LOST_MESSAGE)))
  const moveSignal = AbortSignal.any([signal, leaseLost.signal])
  const moved: Group = { ...to.repo, radminNetwork: group.radminNetwork, radminPassword: group.radminPassword }
  try {
    const commit = await copyGroup({ from: { repo: group, credentials }, to, onProgress, signal: moveSignal })
    await assertHead(source, WORLD_BRANCH, commit, moveSignal)
    await lease.retire(encodeInvite(moved), startedAt!)
    return moved
  } catch (error) {
    lease.stopHeartbeat()
    // Taken over by this account on another PC, the lock belongs to whoever is playing there.
    const isStillOurs = lease.heldLock?.startedAt === startedAt
    if (isStillOurs) await lease.release().catch((failure: unknown) => console.warn('Trava não liberada, ela vence sozinha', failure))
    throw error
  }
}

/** Whoever slept through several moves goes straight to the last one, without an account for each stop. */
export const earlierPlacesOf = ({ owner, name, driveFolderId, movedFrom = [] }: Group): StoredRepo[] => [...movedFrom, { owner, name, driveFolderId }]
