import { relative } from 'node:path'
import type { LocalProfile, WorldRepo } from '../../shared/contract'
import { MAX_BACKUP_LIMIT, MIN_BACKUP_LIMIT } from '../../shared/initial-states'
import type { ProfileStore } from '../account/profile-store'

const INVALID_LIMIT_MESSAGE = `Escolha de ${MIN_BACKUP_LIMIT} a ${MAX_BACKUP_LIMIT}`
const UNSENT_WORLD_MESSAGE = 'Envie os mundos pendentes antes'

// relative() ignores case and trailing separators on Windows, so the same folder typed differently stays the same.
const isSameFolder = (folder: string | undefined, other: string): boolean => folder !== undefined && relative(folder, other) === ''

/** World folders were chosen against the old saves folder, so each group picks again in the new one. */
const withSavesDir = (profile: LocalProfile, savesDir: string): LocalProfile => ({
  ...profile,
  settings: { ...profile.settings, savesDir },
  groups: profile.groups.map(({ worldFolder: _worldFolder, ...group }) => group)
})

/** An unsent world lives only in the old folder; the new one would start from the repository and lose it. */
export async function changeSavesDir(
  profiles: ProfileStore,
  savesDir: string,
  hasUnsentWorld: (repo: WorldRepo) => Promise<boolean>
): Promise<void> {
  const { settings, groups } = await profiles.load()
  if (isSameFolder(settings.savesDir, savesDir)) return
  for (const group of groups) {
    if (await hasUnsentWorld(group)) throw new Error(UNSENT_WORLD_MESSAGE)
  }
  await profiles.update((profile) => withSavesDir(profile, savesDir))
}

export async function changeBackupLimit(profiles: ProfileStore, limit: number): Promise<void> {
  if (!Number.isInteger(limit) || limit < MIN_BACKUP_LIMIT || limit > MAX_BACKUP_LIMIT) throw new Error(INVALID_LIMIT_MESSAGE)
  await profiles.update((profile) => ({ ...profile, settings: { ...profile.settings, backupLimit: limit } }))
}
