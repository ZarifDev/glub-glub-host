import { WORLD_BRANCH } from '../group/repo-layout'
import type { StoredVersion } from './blob-reader'
import type { LocalFiles } from './local-files'
import { readExpectedWorld } from './remote-world'
import { totalSize, trackProgress } from './transfer-progress'
import { findRemoved } from './tree-diff'
import { findPendingUploads, type UploadRequest } from './upload-files'

const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub refuses blobs above 100 MB.
const MAX_FILE_MEGABYTES = 100

const fileTooLargeMessage = (path: string): string => `${path} passa de ${MAX_FILE_MEGABYTES} MB`

export interface PushRequest extends UploadRequest {
  baseCommit: string | undefined
  message: string
  authorName: string
  /** The version at `baseCommit`, when it was just read. */
  remote?: StoredVersion
}

function assertUploadable(files: LocalFiles): void {
  for (const [path, file] of files) {
    if (file.size > MAX_FILE_MEGABYTES * BYTES_PER_MEGABYTE) throw new Error(fileTooLargeMessage(path))
  }
}

/** Replaces the world branch with `files` in one parentless commit, only if nobody moved it from `baseCommit`. */
export async function pushFiles(request: PushRequest): Promise<string | undefined> {
  const { storage, baseCommit, message, authorName, listener, signal } = request
  assertUploadable(request.files)
  // Publishing refuses a branch that moved since, so the version just read serves.
  const remote = request.remote ?? (await readExpectedWorld(storage, baseCommit, signal))
  const files = await findPendingUploads(request, remote.blobs)
  const removed = findRemoved(request.files, remote.blobs)
  if (files.length === 0 && removed.length === 0) return baseCommit
  const addDone = trackProgress(totalSize(files), listener.onProgress)
  return storage.publish({
    branch: WORLD_BRANCH,
    baseCommit,
    base: remote.blobs,
    files,
    removed,
    message,
    authorName,
    signal,
    onRateLimitWait: listener.onRateLimitWait,
    onStored: ({ size }) => addDone(size)
  })
}
