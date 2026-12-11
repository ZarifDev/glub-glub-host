import { setTimeout as delay } from 'node:timers/promises'
import type { GitHubClient } from '../github/client'
import { uploadInBatches, type BulkFile } from '../github/bulk-upload'
import type { RemoteBlob, TreeChange } from '../github/git-data'
import { uploadBlob } from '../github/git-data'
import { runConcurrently } from '../storage/run-concurrently'
import type { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import { totalSize, trackProgress, type SyncListener } from './transfer-progress'

const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub's secondary limit allows 80 content writes per minute; this pace stays at 75.
const BLOB_UPLOAD_INTERVAL_MS = 800
// Only small files are batched: a big one is a request of its own either way.
const MAX_BATCHED_FILE_BYTES = BYTES_PER_MEGABYTE
const MIN_BATCHED_FILES = 8

export interface UploadRequest {
  client: GitHubClient
  files: LocalFiles
  cache: HashCache
  listener: SyncListener
  signal: AbortSignal
}

type UploadPacer = (signal: AbortSignal) => Promise<void>

function createUploadPacer(): UploadPacer {
  let nextSlot = 0
  return (signal) => {
    const now = Date.now()
    const waitMs = Math.max(nextSlot - now, 0)
    nextSlot = Math.max(nextSlot, now) + BLOB_UPLOAD_INTERVAL_MS
    return delay(waitMs, undefined, { signal })
  }
}

/** Files the remote lacks or may hold differently; the rest are known equal without reading them. */
export function findPushCandidates(files: LocalFiles, cache: HashCache, remoteBlobs: Map<string, RemoteBlob>): LocalFiles {
  return new Map(
    [...files].filter(([path, file]) => {
      const remoteSha = remoteBlobs.get(path)?.sha
      // Without the first test a new file with nothing cached would compare undefined to undefined and never go.
      return remoteSha === undefined || cache.peek(path, file) !== remoteSha
    })
  )
}

/** Files whose content is not on the remote yet, with the blob sha each one will have. */
async function findPendingUploads({ files, cache, signal }: UploadRequest, remoteBlobs: Map<string, RemoteBlob>): Promise<BulkFile[]> {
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

/** A failed batch only means its files go one by one, as before. */
async function uploadInBatchesIfWorthIt(
  { client, listener, signal }: UploadRequest,
  pending: BulkFile[],
  anchorCommit: string,
  pace: UploadPacer,
  markStored: (file: BulkFile) => void
): Promise<void> {
  const files = pending.filter((file) => file.size <= MAX_BATCHED_FILE_BYTES)
  if (files.length < MIN_BATCHED_FILES) return
  try {
    await uploadInBatches({
      client,
      files,
      anchorCommit,
      signal,
      beforeRequest: pace,
      onRateLimitWait: listener.onRateLimitWait,
      onBatchStored: (batch) => batch.forEach(markStored)
    })
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Envio em lote falhou, enviando arquivo por arquivo', error)
  }
}

/** Puts every changed file's content on the remote and returns the tree entries that point at it. */
export async function uploadChangedFiles(request: UploadRequest, remoteBlobs: Map<string, RemoteBlob>, anchorCommit: string | undefined): Promise<TreeChange[]> {
  const { client, listener, signal } = request
  const pending = await findPendingUploads(request, remoteBlobs)
  const addDone = trackProgress(totalSize(pending), listener.onProgress)
  const pace = createUploadPacer()
  const changes = new Map<string, TreeChange>()
  const markStored = ({ path, sha, size }: BulkFile): void => {
    changes.set(path, { path, sha })
    addDone(size)
  }
  if (anchorCommit) await uploadInBatchesIfWorthIt(request, pending, anchorCommit, pace, markStored)
  await runConcurrently(
    pending.filter(({ path }) => !changes.has(path)),
    async (file, taskSignal) => {
      await pace(taskSignal)
      markStored({ ...file, sha: await uploadBlob(client, await file.read(), taskSignal, listener.onRateLimitWait) })
    },
    signal
  )
  return [...changes.values()]
}
