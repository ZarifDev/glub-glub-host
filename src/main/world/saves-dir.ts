import { stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { isMissingFileError, readFileIfExists } from '../storage/stored-file'

const MINECRAFT_FOLDER = '.minecraft'
export const SAVES_FOLDER = 'saves'
// The Microsoft Store launcher keeps its profiles in a file of its own.
export const LAUNCHER_PROFILE_FILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json']

interface LauncherProfile {
  gameDir?: string
  lastUsed?: string
}

interface LauncherProfiles {
  profiles?: Record<string, LauncherProfile>
}

export interface SavesDirEnvironment {
  appData: string
  readText(path: string): Promise<string | undefined>
  isDirectory(path: string): Promise<boolean>
}

async function readLauncherProfiles(env: SavesDirEnvironment, minecraftDir: string): Promise<LauncherProfile[]> {
  const profiles: LauncherProfile[] = []
  for (const file of LAUNCHER_PROFILE_FILES) {
    const text = await env.readText(join(minecraftDir, file))
    if (text === undefined) continue
    try {
      profiles.push(...Object.values((JSON.parse(text) as LauncherProfiles).profiles ?? {}))
    } catch (error) {
      console.warn('Perfis do launcher ilegíveis', file, error)
    }
  }
  return profiles
}

/** Most recently used profile first; a profile without gameDir plays in .minecraft. */
async function listGameDirs(env: SavesDirEnvironment): Promise<string[]> {
  const minecraftDir = join(env.appData, MINECRAFT_FOLDER)
  const profiles = await readLauncherProfiles(env, minecraftDir)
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
    readText: async (path) => (await readFileIfExists(path))?.toString('utf8'),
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
