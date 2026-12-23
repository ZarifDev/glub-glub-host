import type { GroupSettings, StoredRepo } from '../../shared/contract'
import type { GroupStorage } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { rewriteFile } from '../group-storage/rewrite-file'
import { assertNoActiveHost } from '../session/host-lease'
import { readWorldVersion } from '../world/level-version'
import { SETTINGS_FILE, WORLD_BRANCH } from './repo-layout'

const SETTINGS_LOCATION = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
const SETTINGS_COMMIT_MESSAGE = 'Configuração do servidor'
const SETTINGS_MISSING_MESSAGE = 'Configuração do servidor não encontrada'

export const encodeGroupSettings = (settings: GroupSettings): Buffer =>
  Buffer.from(`${JSON.stringify(settings, null, 2)}\n`)

const decodeGroupSettings = (content: Buffer): GroupSettings => JSON.parse(content.toString('utf8')) as GroupSettings

/** An imported world sets the group's version: a newer server would convert it for good. */
export async function withWorldVersion(settings: GroupSettings, worldFolder: string): Promise<GroupSettings> {
  return { ...settings, minecraftVersion: (await readWorldVersion(worldFolder)) ?? settings.minecraftVersion }
}

export async function readGroupSettings(storage: GroupStorage, signal?: AbortSignal): Promise<GroupSettings | undefined> {
  const file = await storage.readFile(SETTINGS_LOCATION, signal)
  return file && decodeGroupSettings(file.content)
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

export type SettingsChange = Partial<GroupSettings> | ((current: GroupSettings) => Partial<GroupSettings>)

export async function updateGroupSettings(repo: StoredRepo, change: SettingsChange, credentials: StorageCredentials): Promise<GroupSettings> {
  const storage = openGroupStorage(repo, credentials)
  const content = await rewriteFile(storage, {
    location: SETTINGS_LOCATION,
    message: SETTINGS_COMMIT_MESSAGE,
    compose: (file) => {
      if (!file) throw new Error(SETTINGS_MISSING_MESSAGE)
      const current = decodeGroupSettings(file)
      return encodeGroupSettings({ ...current, ...(typeof change === 'function' ? change(current) : change) })
    },
    // Whoever hosts sends the world to this same branch, and could not if it moved.
    assertAllowed: () => assertNoActiveHost(storage)
  })
  return decodeGroupSettings(content)
}
