import { join } from 'node:path'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { LAUNCHER_PROFILE_FILES } from '../launcher/official-profiles'

export interface GameProfile {
  key: string
  name: string
  gameDir: string
  lastVersionId: string
  javaArgs: string
}

interface LauncherFile {
  profiles?: Record<string, Partial<GameProfile>>
}

/** Adds the group to the official launcher, pointing at its own game folder. */
export async function saveLauncherProfile(minecraftDir: string, { key, ...profile }: GameProfile): Promise<void> {
  for (const file of LAUNCHER_PROFILE_FILES) {
    const path = join(minecraftDir, file)
    // The launcher's own file: left as it is when damaged, and it does not stop the mods.
    const launcher = await readJsonIfExists<LauncherFile>(path).catch((error: unknown) => console.warn('Perfis do launcher não lidos', error))
    if (!launcher) continue
    const current = launcher.profiles?.[key]
    const isSaved = current?.gameDir === profile.gameDir && current.lastVersionId === profile.lastVersionId && current.name === profile.name
    if (isSaved) continue
    const now = new Date().toISOString()
    // Java arguments are the player's to tune once the profile exists.
    const javaArgs = current?.javaArgs ?? profile.javaArgs
    const added = { ...current, ...profile, javaArgs, type: 'custom', created: now, lastUsed: now }
    await writeJsonAtomic(path, { ...launcher, profiles: { ...launcher.profiles, [key]: added } })
  }
}
