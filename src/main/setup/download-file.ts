import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'
import type { TransferProgress } from '../../shared/contract'

export async function downloadFile(
  url: string,
  destination: string,
  onProgress: (progress: TransferProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(`Falha no download (${response.status}): ${url}`)

  const totalBytes = Number(response.headers.get('content-length') ?? 0)
  const temporaryPath = `${destination}.tmp`
  let doneBytes = 0
  const countBytes = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      doneBytes += chunk.length
      onProgress({ doneBytes, totalBytes })
      done(null, chunk)
    }
  })

  await mkdir(dirname(destination), { recursive: true })
  try {
    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream),
      countBytes,
      createWriteStream(temporaryPath)
    )
  } catch (error) {
    await rm(temporaryPath, { force: true })
    throw error
  }
  await rename(temporaryPath, destination)
}
