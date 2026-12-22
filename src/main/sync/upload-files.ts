import type { BulkFile, FileChange, GroupStorage, StoredBlob } from '../group-storage/group-storage'
import { runConcurrently } from '../storage/run-concurrently'
import type { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import { totalSize, trackProgress, type SyncListener } from './transfer-progress'

export interface UploadRequest {
  storage: GroupStorage
  files: LocalFiles
  cache: HashCache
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
async function findPendingUploads({ files, cache, signal }: UploadRequest, remoteBlobs: Map<string, StoredBlob>): Promise<BulkFile[]> {
  const pending: BulkFile[] = []
  await runConcurrently(
    [...findPushCandidates(files, cache, remoteBlobs)],
    async ([path, file]) => {
      const { sha } = await cache.resolve(path, file)
      if (remoteBlobs.get(path)?.sha !== sha) pending.push({ path, sha, size: file.size, read: file.read })
    },
    signal
  )
  return pending
}

/** Puts every changed file's content on the remote and returns the changes that point at it. */
export async function uploadChangedFiles(request: UploadRequest, remoteBlobs: Map<string, StoredBlob>, baseCommit: string | undefined): Promise<FileChange[]> {
  const { storage, listener, signal } = request
  const pending = await findPendingUploads(request, remoteBlobs)
  if (pending.length === 0) return []
  const addDone = trackProgress(totalSize(pending), listener.onProgress)
  return storage.uploadFiles({ files: pending, baseCommit, signal, onRateLimitWait: listener.onRateLimitWait, onStored: ({ size }) => addDone(size) })
}
