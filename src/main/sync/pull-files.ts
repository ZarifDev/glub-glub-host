import { rm, stat } from 'node:fs/promises'
import { BranchMovedError, type GroupStorage } from '../group-storage/group-storage'
import { runConcurrently } from '../storage/run-concurrently'
import { writeFileAtomic } from '../storage/stored-file'
import { openBlobReader, readHistory, type WantedBlob } from './blob-reader'
import type { HashCache } from './hash-cache'
import { isWorldChanged, readRemoteWorld } from './remote-world'
import type { SectorMaps } from './sector-maps'
import { isIgnoredPath } from './sync-paths'
import { totalSize, trackProgress, type SyncListener } from './transfer-progress'
import { findChanged, findRemoved } from './tree-diff'
import { assertWorldClosed } from './world-errors'
import { isWorldPath, listLayoutFiles, localPathOf, type WorldLayout } from './world-layout'

// Mostly waiting for the answer to each one, so more at once than an upload has.
const DOWNLOADS_AT_ONCE = 12

export type PathScope = (repoPath: string) => boolean

const EVERY_PATH: PathScope = () => true
export const SERVER_FILES_ONLY: PathScope = (repoPath) => !isWorldPath(repoPath)

export interface PullRequest {
  storage: GroupStorage
  layout: WorldLayout
  cache: HashCache
  sectorMaps: SectorMaps
  listener: SyncListener
  signal: AbortSignal
  isInScope?: PathScope
}

/** Leaves the files in scope as the world branch has them, and answers the version they are now. */
export async function pullFiles({ storage, layout, cache, sectorMaps, listener, signal, isInScope = EVERY_PATH }: PullRequest): Promise<string | undefined> {
  const [remote, history] = await Promise.all([readRemoteWorld(storage, signal), readHistory(storage, signal)])
  // A different host may have sent a world since the settings-only inspection.
  if (isInScope === SERVER_FILES_ONLY && isWorldChanged(remote.blobs, cache.syncedShas())) throw new BranchMovedError()
  const remoteBlobs = new Map([...remote.blobs].filter(([path]) => !isIgnoredPath(path) && isInScope(path)))
  const local = new Map([...(await listLayoutFiles(layout))].filter(([path]) => isInScope(path)))
  const localShas = new Map<string, { sha: string }>()
  for (const [path, file] of local) {
    if (remoteBlobs.has(path)) localShas.set(path, { sha: (await cache.resolve(path, file)).sha })
  }
  const wanted = findChanged(remoteBlobs, localShas).map((path): WantedBlob => {
    const known = localShas.get(path)
    return { path, blob: remoteBlobs.get(path)!, ...(known && { local: { sha: known.sha, read: local.get(path)!.read } }) }
  })
  const addDone = trackProgress(totalSize(wanted.map(({ blob }) => blob)), listener.onProgress)
  const reader = await openBlobReader(storage, remote, wanted, signal, history)
  try {
    await runConcurrently(
      wanted,
      async (entry, taskSignal) => {
        const { path, blob } = entry
        const target = localPathOf(layout, path)
        const content = await reader.read(entry, taskSignal)
        taskSignal.throwIfAborted()
        if (isWorldPath(path)) await assertWorldClosed(layout.worldDir)
        await writeFileAtomic(target, content)
        cache.remember(path, await stat(target), blob.sha)
        sectorMaps.learn(path, blob.sha, content)
        addDone(blob.size)
      },
      signal,
      DOWNLOADS_AT_ONCE
    )
  } finally {
    await reader.dispose()
  }
  signal.throwIfAborted()
  await assertWorldClosed(layout.worldDir)
  await runConcurrently(findRemoved(remoteBlobs, local), async (path) => {
    if (isWorldPath(path)) await assertWorldClosed(layout.worldDir)
    await rm(localPathOf(layout, path), { force: true })
  }, signal)
  cache.retainWhere((path) => remoteBlobs.has(path) || !isInScope(path))
  return remote.commit
}
