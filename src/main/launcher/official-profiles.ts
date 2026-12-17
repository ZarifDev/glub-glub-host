import { join } from 'node:path'
import { readJsonIfExists } from '../storage/stored-file'

export const LAUNCHER_PROFILE_FILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'] as const

interface LauncherProfile {
  gameDir?: string
  lastUsed?: string
}

function parseProfile(profile: unknown): LauncherProfile | undefined {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return undefined
  const { gameDir, lastUsed } = profile as { gameDir?: unknown; lastUsed?: unknown }
  return {
    gameDir: typeof gameDir === 'string' ? gameDir : undefined,
    lastUsed: typeof lastUsed === 'string' ? lastUsed : undefined
  }
}

export async function readLauncherProfiles(
  minecraftDir: string,
  readProfilesFile: (path: string) => Promise<unknown> = readJsonIfExists
): Promise<LauncherProfile[]> {
  const profiles: LauncherProfile[] = []
  for (const file of LAUNCHER_PROFILE_FILES) {
    try {
      const saved = await readProfilesFile(join(minecraftDir, file)) as { profiles?: unknown } | undefined
      const entries = saved?.profiles
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue
      for (const entry of Object.values(entries)) {
        const profile = parseProfile(entry)
        if (profile) profiles.push(profile)
      }
    } catch (error) {
      console.warn('Perfis do launcher não lidos', file, error)
    }
  }
  return profiles
}
