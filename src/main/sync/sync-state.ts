import { rm } from 'node:fs/promises'
import { pathExists, readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { syncPathsFor } from './sync-paths'

export interface SyncState {
  baseCommit?: string
  hasUnsentChanges: boolean
}

const NO_LOCAL_CHANGES: SyncState = { hasUnsentChanges: false }
// An unreadable state might hide unsent progress, so it is treated as unsent: the next pull backs it up first.
const UNKNOWN_LOCAL_CHANGES: SyncState = { hasUnsentChanges: true }

export async function loadSyncState(path: string): Promise<SyncState> {
  try {
    const state = await readJsonIfExists<SyncState>(path)
    // An emptied state is as unreliable as an unreadable one.
    return state ?? ((await pathExists(path)) ? UNKNOWN_LOCAL_CHANGES : NO_LOCAL_CHANGES)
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
