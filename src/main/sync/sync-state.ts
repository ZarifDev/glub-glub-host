import { rm } from 'node:fs/promises'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { syncPathsFor } from './sync-paths'

export interface SyncState {
  baseCommit?: string
  hasUnsentChanges: boolean
}

export type HostStart = 'resume' | 'pull'

const NO_LOCAL_CHANGES: SyncState = { hasUnsentChanges: false }
// An unreadable state might hide unsent progress, so it is treated as unsent: the next pull backs it up first.
const UNKNOWN_LOCAL_CHANGES: SyncState = { hasUnsentChanges: true }

/**
 * The local world only wins when it holds unsent progress made on top of what the repository still has.
 * A missing local world (moved or deleted folder) never wins, or an empty world would be pushed over the real one.
 */
export function planHostStart(state: SyncState, remoteHead: string | undefined, hasLocalWorld: boolean): HostStart {
  return hasLocalWorld && state.hasUnsentChanges && state.baseCommit === remoteHead ? 'resume' : 'pull'
}

export async function loadSyncState(path: string): Promise<SyncState> {
  try {
    return (await readJsonIfExists<SyncState>(path)) ?? NO_LOCAL_CHANGES
  } catch (error) {
    console.warn('Estado de sincronização ilegível', error)
    return UNKNOWN_LOCAL_CHANGES
  }
}

export const saveSyncState = (path: string, state: SyncState): Promise<void> => writeJsonAtomic(path, state)

export const hasUnsentWorld = async (serverDir: string): Promise<boolean> =>
  (await loadSyncState(syncPathsFor(serverDir).syncState)).hasUnsentChanges

/** After the world branch is rewritten the local link to it is meaningless; the next start pulls. */
export const resetSyncState = (serverDir: string): Promise<void> => rm(syncPathsFor(serverDir).syncState, { force: true })
