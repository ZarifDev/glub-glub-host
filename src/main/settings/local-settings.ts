import { totalmem } from 'node:os'
import { relative } from 'node:path'
import type { LocalProfile, LocalSettings, WorldRepo } from '../../shared/contract'
import { MAX_BACKUP_LIMIT, MAX_SYNC_INTERVAL_MINUTES, MIN_BACKUP_LIMIT, MIN_SYNC_INTERVAL_MINUTES } from '../../shared/initial-states'
import type { ProfileStore } from '../account/profile-store'
import { applyLoginItem } from '../app/login-item'
import { isServerMemory } from '../session/minecraft/memory-budget'

const INVALID_LIMIT_MESSAGE = `Escolha de ${MIN_BACKUP_LIMIT} a ${MAX_BACKUP_LIMIT}`
const UNSENT_WORLD_MESSAGE = 'Envie os mundos pendentes antes'

// relative() ignores case and trailing separators on Windows, so the same folder typed differently stays the same.
const isSameFolder = (folder: string | undefined, other: string): boolean => folder !== undefined && relative(folder, other) === ''

/** World folders were chosen against the old saves folder, so each group picks again in the new one. */
const withSavesDir = (profile: LocalProfile, savesDir: string): LocalProfile => ({
  ...profile,
  settings: { ...profile.settings, savesDir },
  groups: profile.groups.map(({ worldFolder, ...group }) => (group.hasMods ? { ...group, worldFolder } : group))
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
  await updateSettings(profiles, { backupLimit: limit })
}

export async function changeBackupsDir(profiles: ProfileStore, backupsDir: string | undefined): Promise<void> {
  await updateSettings(profiles, { backupsDir })
}

const INVALID_INTERVAL_MESSAGE = `Escolha de ${MIN_SYNC_INTERVAL_MINUTES} a ${MAX_SYNC_INTERVAL_MINUTES} min`

const updateSettings = (profiles: ProfileStore, change: Partial<LocalSettings>): Promise<LocalProfile> =>
  profiles.update((profile) => ({ ...profile, settings: { ...profile.settings, ...change } }))

export async function changeAutoSync(profiles: ProfileStore, isAutoSyncEnabled: boolean): Promise<void> {
  await updateSettings(profiles, { isAutoSyncEnabled })
}

export async function changeOpensAtLogin(profiles: ProfileStore, opensAtLogin: boolean): Promise<void> {
  await updateSettings(profiles, { opensAtLogin })
  applyLoginItem(opensAtLogin)
}

export async function changeSyncInterval(profiles: ProfileStore, minutes: number): Promise<void> {
  const isValid = Number.isInteger(minutes) && minutes >= MIN_SYNC_INTERVAL_MINUTES && minutes <= MAX_SYNC_INTERVAL_MINUTES
  if (!isValid) throw new Error(INVALID_INTERVAL_MESSAGE)
  await updateSettings(profiles, { syncIntervalMinutes: minutes })
}

const INVALID_MEMORY_MESSAGE = 'Este PC não tem essa memória'

export async function changeServerMemory(profiles: ProfileStore, serverMemoryMb: number | undefined): Promise<void> {
  if (serverMemoryMb !== undefined && !isServerMemory(serverMemoryMb, totalmem())) throw new Error(INVALID_MEMORY_MESSAGE)
  await updateSettings(profiles, { serverMemoryMb })
}
