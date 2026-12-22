import type { GroupStorage, SnapshotFiles, StoredBlob } from '../group-storage/group-storage'
import { totalSize } from './transfer-progress'

// Below this the per-file requests cost less than building the archive; above the size cap the archive carries too much.
const MIN_SNAPSHOT_FILES = 24
const MAX_SNAPSHOT_BYTES = 300 * 1024 * 1024

export interface StoredVersion {
  commit?: string
  blobs: Map<string, StoredBlob>
}

export interface BlobReader {
  read(path: string, blob: StoredBlob, signal: AbortSignal): Promise<Buffer>
  dispose(): Promise<void>
}

async function downloadArchive(storage: GroupStorage, { commit, blobs }: StoredVersion, wantedCount: number, signal: AbortSignal): Promise<SnapshotFiles | undefined> {
  if (!storage.downloadSnapshot || !commit || wantedCount < MIN_SNAPSHOT_FILES || totalSize([...blobs.values()]) > MAX_SNAPSHOT_BYTES) return undefined
  try {
    return await storage.downloadSnapshot(commit, signal)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Arquivo único do mundo não baixado, baixando arquivo por arquivo', error)
    return undefined
  }
}

/** Many files come faster as one archive; whatever it lacks is still fetched on its own. */
export async function openBlobReader(storage: GroupStorage, version: StoredVersion, wantedCount: number, signal: AbortSignal): Promise<BlobReader> {
  const archive = await downloadArchive(storage, version, wantedCount, signal)
  return {
    read: async (path, blob, taskSignal) => (await archive?.read(path, blob.sha)) ?? storage.downloadBlob(blob, taskSignal),
    dispose: async () => archive?.dispose()
  }
}
