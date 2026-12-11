import { access } from 'node:fs/promises'
import { join } from 'node:path'

export const LEVEL_FILE = 'level.dat'
/** Minecraft holds an exclusive lock on this file while the world is open, in singleplayer or on a server. */
export const SESSION_LOCK_FILE = 'session.lock'

const NOT_A_WORLD_MESSAGE = `A pasta não é um mundo (falta ${LEVEL_FILE})`

export async function assertIsWorldFolder(folder: string): Promise<void> {
  try {
    await access(join(folder, LEVEL_FILE))
  } catch (error) {
    throw new Error(NOT_A_WORLD_MESSAGE, { cause: error })
  }
}
