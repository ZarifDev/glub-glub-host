import type { LocalProfile } from '../../shared/contract'
import { MAX_BACKUP_LIMIT, MIN_BACKUP_LIMIT } from '../../shared/initial-states'
import type { ProfileStore } from '../account/profile-store'

const INVALID_LIMIT_MESSAGE = `Escolha de ${MIN_BACKUP_LIMIT} a ${MAX_BACKUP_LIMIT}`

/** World folders were chosen against the old saves folder, so each group picks again in the new one. */
const withSavesDir = (profile: LocalProfile, savesDir: string): LocalProfile =>
  profile.settings.savesDir === savesDir
    ? profile
    : {
        ...profile,
        settings: { ...profile.settings, savesDir },
        groups: profile.groups.map(({ worldFolder: _worldFolder, ...group }) => group)
      }

export async function changeSavesDir(profiles: ProfileStore, savesDir: string): Promise<void> {
  await profiles.update((profile) => withSavesDir(profile, savesDir))
}

export async function changeBackupLimit(profiles: ProfileStore, limit: number): Promise<void> {
  if (!Number.isInteger(limit) || limit < MIN_BACKUP_LIMIT || limit > MAX_BACKUP_LIMIT) throw new Error(INVALID_LIMIT_MESSAGE)
  await profiles.update((profile) => ({ ...profile, settings: { ...profile.settings, backupLimit: limit } }))
}
