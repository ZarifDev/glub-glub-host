import { assertHead, type GroupStorage, type StoredBlob } from '../group-storage/group-storage'
import { WORLD_BRANCH } from '../group/repo-layout'
import type { StoredVersion } from './blob-reader'
import { isIgnoredPath } from './sync-paths'
import { findChanged, findRemoved } from './tree-diff'
import { isWorldPath } from './world-layout'

export async function readWorldAt(storage: GroupStorage, commit: string | undefined, signal: AbortSignal): Promise<StoredVersion> {
  if (!commit) return { blobs: new Map() }
  return { commit, blobs: (await storage.readSnapshot(commit, signal)).blobs }
}

export const readRemoteWorld = async (storage: GroupStorage, signal: AbortSignal): Promise<StoredVersion> =>
  readWorldAt(storage, await storage.readHead(WORLD_BRANCH, signal), signal)

/** Checks the head before reading the tree, so a moved branch never costs a tree read. */
export async function readExpectedWorld(storage: GroupStorage, baseCommit: string | undefined, signal: AbortSignal): Promise<StoredVersion> {
  await assertHead(storage, WORLD_BRANCH, baseCommit, signal)
  return readWorldAt(storage, baseCommit, signal)
}

/** The world files differ from the last synced state; settings commits only touch files outside it. */
export function isWorldChanged(remote: Map<string, StoredBlob>, synced: Map<string, { sha: string }>): boolean {
  const worldOf = <File>(files: Map<string, File>): Map<string, File> =>
    new Map([...files].filter(([path]) => isWorldPath(path) && !isIgnoredPath(path)))
  const remoteWorld = worldOf(remote)
  const syncedWorld = worldOf(synced)
  return findChanged(remoteWorld, syncedWorld).length > 0 || findRemoved(remoteWorld, syncedWorld).length > 0
}
