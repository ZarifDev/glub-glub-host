import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissingFileError } from '../storage/stored-file'

export const MINECRAFT_FOLDER = '.minecraft'
export const INSTANCE_GAME_FOLDERS = ['minecraft', MINECRAFT_FOLDER] as const
export const GAME_LOG = join('logs', 'latest.log')

export async function listFolders(parent: string): Promise<string[]> {
  try {
    const entries = await readdir(parent, { withFileTypes: true })
    return entries.filter((entry) => entry.isDirectory()).map((entry) => join(parent, entry.name))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}
