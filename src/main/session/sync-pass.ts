import type { LastUpload } from '../../shared/contract'
import { decideSync, type SyncAction } from '../sync/sync-decision'
import { isUnsendableWorld } from '../sync/world-errors'
import type { WorldSync } from '../sync/world-sync'
import { NO_SERVER_ADDRESS } from '../../shared/host-lock'
import type { HostLease } from './host-lease'

const LEASE_LOST_MESSAGE = 'Outro jogador assumiu a trava'

export interface SyncPassDeps {
  worldSync: WorldSync
  lease: HostLease
  playerName: string
  isWorldOpen(): Promise<boolean>
  onAction(action: Exclude<SyncAction, 'none'>): void
}

export type SyncPassOutcome =
  | { kind: 'waiting-host' }
  | { kind: 'waiting-world-closed' }
  | { kind: 'done'; conflictCopy?: string; worldBytes: number; lastUpload?: LastUpload }

/**
 * One look at the world: download what others sent, upload what was played here, keep a copy when both
 * changed. Never touches a world another host holds or that Minecraft has open.
 */
export async function runSyncPass(deps: SyncPassDeps, signal: AbortSignal): Promise<SyncPassOutcome> {
  const { worldSync, lease } = deps
  if (await lease.findRemoteHost()) return { kind: 'waiting-host' }
  if (await deps.isWorldOpen()) return { kind: 'waiting-world-closed' }
  const inspection = await worldSync.inspect(signal)
  const action = decideSync(inspection.facts)
  if (action !== 'none') deps.onAction(action)
  let conflictCopy: string | undefined
  if (action === 'upload') {
    if (!(await uploadWithLock(deps, signal))) return { kind: 'waiting-host' }
  } else {
    conflictCopy = await worldSync.reconcile(inspection.facts, signal)
    await lease.releaseLeftoverUploadLock()
  }
  const after = action === 'none' ? inspection : await worldSync.inspect(signal)
  return { kind: 'done', conflictCopy, worldBytes: after.worldBytes, lastUpload: after.lastUpload }
}

/**
 * The lock is marked as owing the world, so nobody hosts an older one meanwhile. A failed hosting upload
 * keeps it that way until it goes through; a failed singleplayer upload lets go, since that change stays
 * on disk and is found again by the next pass.
 */
async function uploadWithLock(deps: SyncPassDeps, signal: AbortSignal): Promise<boolean> {
  const { worldSync, lease } = deps
  const isHostingOwed = await worldSync.hasUnsentChanges()
  const claim = await lease.claim({ playerName: deps.playerName, radminIp: NO_SERVER_ADDRESS, hasUnsentWorld: true })
  if (claim.kind === 'taken') return false
  const leaseLost = new AbortController()
  lease.startHeartbeat(() => leaseLost.abort(new Error(LEASE_LOST_MESSAGE)))
  const uploadSignal = AbortSignal.any([signal, leaseLost.signal])
  try {
    const facts = (await worldSync.inspect(uploadSignal)).facts
    await worldSync.reconcile(facts, uploadSignal)
    await worldSync.pushFinal(uploadSignal)
  } catch (error) {
    lease.stopHeartbeat()
    if (!isHostingOwed || isUnsendableWorld(error)) await releaseLease(lease)
    throw error
  }
  await lease.release()
  return true
}

async function releaseLease(lease: HostLease): Promise<void> {
  try {
    await lease.release()
  } catch (error) {
    console.warn('Trava não liberada, ela vence sozinha', error)
  }
}
