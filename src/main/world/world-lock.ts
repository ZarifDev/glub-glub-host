import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissingFileError } from '../storage/stored-file'
import { SESSION_LOCK_FILE } from './world-files'

/** On Windows the lock is mandatory, so reading the file fails with EBUSY while Minecraft holds it. */
export async function isWorldOpen(worldDir: string): Promise<boolean> {
  try {
    await readFile(join(worldDir, SESSION_LOCK_FILE))
    return false
  } catch (error) {
    if (isMissingFileError(error)) return false
    if ((error as NodeJS.ErrnoException).code === 'EBUSY') return true
    throw error
  }
}
