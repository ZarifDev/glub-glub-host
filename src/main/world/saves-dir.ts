import { stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { MINECRAFT_FOLDER } from '../launcher/game-folders'
import { readLauncherProfiles } from '../launcher/official-profiles'
import { isMissingFileError, readJsonIfExists } from '../storage/stored-file'

export const SAVES_FOLDER = 'saves'

export interface SavesDirEnvironment {
  appData: string
  readProfilesFile(path: string): Promise<unknown>
  isDirectory(path: string): Promise<boolean>
}

/** Most recently used profile first; a profile without gameDir plays in .minecraft. */
async function listGameDirs(env: SavesDirEnvironment): Promise<string[]> {
  const minecraftDir = join(env.appData, MINECRAFT_FOLDER)
  const profiles = await readLauncherProfiles(minecraftDir, env.readProfilesFile)
  const byRecentUse = profiles.sort((first, second) => (second.lastUsed ?? '').localeCompare(first.lastUsed ?? ''))
  return [...byRecentUse.map((profile) => profile.gameDir || minecraftDir), minecraftDir]
}

export async function detectSavesDir(env: SavesDirEnvironment): Promise<string | undefined> {
  for (const gameDir of await listGameDirs(env)) {
    if (await env.isDirectory(gameDir)) return join(gameDir, SAVES_FOLDER)
  }
  return undefined
}

/** Accepts either the game folder or its saves folder. */
export const savesDirOf = (pickedFolder: string): string =>
  basename(pickedFolder).toLowerCase() === SAVES_FOLDER ? pickedFolder : join(pickedFolder, SAVES_FOLDER)

export function diskEnvironment(appData: string): SavesDirEnvironment {
  return {
    appData,
    readProfilesFile: readJsonIfExists,
    isDirectory: async (path) => {
      try {
        return (await stat(path)).isDirectory()
      } catch (error) {
        if (isMissingFileError(error)) return false
        throw error
      }
    }
  }
}
