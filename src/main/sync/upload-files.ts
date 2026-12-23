import type { BulkFile, GroupStorage, StoredBlob } from '../group-storage/group-storage'
import { runConcurrently } from '../storage/run-concurrently'
import type { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import type { SectorMaps } from './sector-maps'
import type { SyncListener } from './transfer-progress'

export interface UploadRequest {
  storage: GroupStorage
  files: LocalFiles
  cache: HashCache
  sectorMaps: SectorMaps
  listener: SyncListener
  signal: AbortSignal
}

/** Files the remote lacks or may hold differently; the rest are known equal without reading them. */
export function findPushCandidates(files: LocalFiles, cache: HashCache, remoteBlobs: Map<string, StoredBlob>): LocalFiles {
  return new Map(
    [...files].filter(([path, file]) => {
      const remoteSha = remoteBlobs.get(path)?.sha
      // Without the first test a new file with nothing cached would compare undefined to undefined and never go.
      return remoteSha === undefined || cache.peek(path, file) !== remoteSha
    })
  )
}

/** Files whose content is not on the remote yet, with the blob sha each one will have. */
export async function findPendingUploads({ files, cache, sectorMaps, signal }: UploadRequest, remoteBlobs: Map<string, StoredBlob>): Promise<BulkFile[]> {
  const pending: BulkFile[] = []
  await runConcurrently(
    [...findPushCandidates(files, cache, remoteBlobs)],
    async ([path, file]) => {
      const { sha } = await cache.resolve(path, file)
      const blob = remoteBlobs.get(path)
      if (blob?.sha === sha) return
      const sectors = blob && sectorMaps.get(blob.sha)
      const read = async (): Promise<Buffer> => {
        const content = await file.read()
        sectorMaps.learn(path, sha, content)
        return content
      }
      pending.push({ path, sha, size: file.size, read, ...(blob && sectors && { base: { blob, sectors } }) })
    },
    signal
  )
  return pending
}
