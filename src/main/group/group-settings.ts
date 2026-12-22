import { setTimeout as delay } from 'node:timers/promises'
import type { GroupSettings, StoredRepo } from '../../shared/contract'
import type { GroupStorage } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { assertNoActiveHost } from '../session/host-lease'
import { readWorldVersion } from '../world/level-version'
import { SETTINGS_FILE, WORLD_BRANCH } from './repo-layout'

const SETTINGS_LOCATION = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
const SETTINGS_COMMIT_MESSAGE = 'Configuração do servidor'
const SETTINGS_MISSING_MESSAGE = 'Configuração do servidor não encontrada'
// The storage can answer reads with the previous file for a moment after a write.
const STALE_WRITE_ATTEMPTS = 4
const STALE_WRITE_RETRY_DELAY_MS = 1_000

export const encodeGroupSettings = (settings: GroupSettings): Buffer =>
  Buffer.from(`${JSON.stringify(settings, null, 2)}\n`)

/** An imported world sets the group's version: a newer server would convert it for good. */
export async function withWorldVersion(settings: GroupSettings, worldFolder: string): Promise<GroupSettings> {
  return { ...settings, minecraftVersion: (await readWorldVersion(worldFolder)) ?? settings.minecraftVersion }
}

export async function readGroupSettings(storage: GroupStorage, signal?: AbortSignal): Promise<GroupSettings | undefined> {
  const file = await storage.readFile(SETTINGS_LOCATION, signal)
  return file && (JSON.parse(file.content.toString('utf8')) as GroupSettings)
}

export async function requireGroupSettings(storage: GroupStorage, signal?: AbortSignal): Promise<GroupSettings> {
  const settings = await readGroupSettings(storage, signal)
  if (!settings) throw new Error(SETTINGS_MISSING_MESSAGE)
  return settings
}

// GitHub needs at least one commit, so the settings file goes in first through the Contents API.
export async function writeGroupSettings(storage: GroupStorage, content: Buffer): Promise<string> {
  const current = await storage.readFile(SETTINGS_LOCATION)
  const written = await storage.writeFile({ ...SETTINGS_LOCATION, content, sha: current?.sha, message: SETTINGS_COMMIT_MESSAGE })
  return written.commitSha
}

export async function updateGroupSettings(repo: StoredRepo, change: Partial<GroupSettings>, credentials: StorageCredentials): Promise<void> {
  const storage = openGroupStorage(repo, credentials)
  await assertNoActiveHost(storage)
  for (let attempt = 1; ; attempt++) {
    const current = await requireGroupSettings(storage)
    try {
      await writeGroupSettings(storage, encodeGroupSettings({ ...current, ...change }))
      return
    } catch (error) {
      if (!storage.isWriteConflict(error) || attempt === STALE_WRITE_ATTEMPTS) throw error
      await delay(STALE_WRITE_RETRY_DELAY_MS)
    }
  }
}
