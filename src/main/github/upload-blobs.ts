import { setTimeout as delay } from 'node:timers/promises'
import type { BulkFile, FileChange, UploadFilesRequest } from '../group-storage/group-storage'
import { runConcurrently } from '../storage/run-concurrently'
import { uploadInBatches } from './bulk-upload'
import type { GitHubClient } from './client'
import { uploadBlob } from './git-data'

const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub's secondary limit allows 80 content writes per minute; this pace stays at 75.
const BLOB_UPLOAD_INTERVAL_MS = 800
// Only small files are batched: a big one is a request of its own either way.
const MAX_BATCHED_FILE_BYTES = BYTES_PER_MEGABYTE
const MIN_BATCHED_FILES = 8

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

/** A failed batch only means its files go one by one, as before. */
async function uploadInBatchesIfWorthIt(
  client: GitHubClient,
  { files, signal, onRateLimitWait }: UploadFilesRequest,
  anchorCommit: string,
  pace: UploadPacer,
  markStored: (file: BulkFile) => void
): Promise<void> {
  const small = files.filter((file) => file.size <= MAX_BATCHED_FILE_BYTES)
  if (small.length < MIN_BATCHED_FILES) return
  try {
    await uploadInBatches({
      client,
      files: small,
      anchorCommit,
      signal,
      beforeRequest: pace,
      onRateLimitWait,
      onBatchStored: (batch) => batch.forEach(markStored)
    })
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Envio em lote falhou, enviando arquivo por arquivo', error)
  }
}

export async function uploadBlobs(client: GitHubClient, request: UploadFilesRequest, anchorCommit: string | undefined): Promise<FileChange[]> {
  const { files, signal, onRateLimitWait, onStored } = request
  const pace = createUploadPacer()
  const changes = new Map<string, FileChange>()
  const markStored = (file: BulkFile): void => {
    changes.set(file.path, { path: file.path, blob: { sha: file.sha, size: file.size } })
    onStored(file)
  }
  if (anchorCommit) await uploadInBatchesIfWorthIt(client, request, anchorCommit, pace, markStored)
  await runConcurrently(
    files.filter(({ path }) => !changes.has(path)),
    async (file, taskSignal) => {
      await pace(taskSignal)
      markStored({ ...file, sha: await uploadBlob(client, await file.read(), taskSignal, onRateLimitWait) })
    },
    signal
  )
  return [...changes.values()]
}
