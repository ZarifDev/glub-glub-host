import { setTimeout as delay } from 'node:timers/promises'
import type { FileLocation, GroupStorage } from './group-storage'

// The storage can answer reads with the previous file for a moment after a write.
const STALE_WRITE_ATTEMPTS = 4
const STALE_WRITE_RETRY_DELAY_MS = 1_000

export interface FileRewrite {
  location: FileLocation
  message: string
  compose(current: Buffer | undefined): Buffer
  /** Looked at beside each read; a rejection keeps the file as it is. */
  assertAllowed?(): Promise<void>
}

/** Written over the very version it was read from, so a change made meanwhile on another PC is never undone. */
export async function rewriteFile(storage: GroupStorage, { location, message, compose, assertAllowed }: FileRewrite): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const [file] = await Promise.all([storage.readFile(location), assertAllowed?.()])
    const content = compose(file?.content)
    try {
      await storage.writeFile({ ...location, content, sha: file?.sha, message })
      return content
    } catch (error) {
      if (!storage.isWriteConflict(error) || attempt === STALE_WRITE_ATTEMPTS) throw error
      await delay(STALE_WRITE_RETRY_DELAY_MS)
    }
  }
}
