import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import type { TransferProgress } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { isMissingFileError, PARTIAL_FILE_SUFFIX } from '../storage/stored-file'

const DOWNLOAD_ATTEMPTS = 3
const DOWNLOAD_FAILED_MESSAGE = 'Download falhou'

export type HashAlgorithm = 'sha1' | 'sha256'

export interface ExpectedDigest {
  algorithm: HashAlgorithm
  digest: string
}

export type ProgressListener = (progress: TransferProgress) => void

export async function hashFile(path: string, algorithm: HashAlgorithm): Promise<string | undefined> {
  const hash = createHash(algorithm)
  try {
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
  return hash.digest('hex')
}

async function downloadFile(source: string | Request, destination: string, onProgress: ProgressListener, signal: AbortSignal): Promise<void> {
  const response = await fetch(source, { signal })
  if (!response.ok || !response.body) throw new Error(`Download respondeu ${response.status}`)
  const totalBytes = Number(response.headers.get('content-length') ?? 0)
  const partialPath = destination + PARTIAL_FILE_SUFFIX
  let doneBytes = 0
  const countBytes = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      doneBytes += chunk.length
      onProgress({ doneBytes, totalBytes })
      done(null, chunk)
    }
  })
  await mkdir(dirname(destination), { recursive: true })
  // A leftover one may be a second name of a good file, which writing into it would ruin.
  await rm(partialPath, { force: true })
  try {
    await pipeline(Readable.fromWeb(response.body as WebReadableStream), countBytes, createWriteStream(partialPath, { flush: true }), { signal })
    await rename(partialPath, destination)
  } catch (error) {
    await rm(partialPath, { force: true }).catch((failure) => console.warn('Download parcial mantido', failure))
    throw error
  }
}

/** Retries both dropped connections and corrupted files before giving up. */
export async function downloadVerified(
  source: string | Request,
  destination: string,
  expected: ExpectedDigest,
  onProgress: ProgressListener,
  signal: AbortSignal
): Promise<void> {
  let lastError: unknown
  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt++) {
    try {
      await downloadFile(source, destination, onProgress, signal)
      if ((await hashFile(destination, expected.algorithm)) === expected.digest.toLowerCase()) return
      await rm(destination, { force: true })
      lastError = new Error(`Arquivo corrompido: ${destination}`)
    } catch (error) {
      if (signal.aborted) throw error
      lastError = error
    }
    console.warn(`Download ${attempt}/${DOWNLOAD_ATTEMPTS} falhou`, lastError)
  }
  throw new RecoverableError(DOWNLOAD_FAILED_MESSAGE, 'retry', { cause: lastError })
}
