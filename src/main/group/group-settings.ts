import { setTimeout as delay } from 'node:timers/promises'
import type { GroupSettings, WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { assertNoActiveHost } from '../session/host-lease'
import { readWorldVersion } from '../world/level-version'
import { SETTINGS_FILE, WORLD_BRANCH } from './repo-layout'

const SETTINGS_LOCATION = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
const SETTINGS_COMMIT_MESSAGE = 'Configuração do grupo'
const SETTINGS_MISSING_MESSAGE = 'Configuração do grupo não encontrada'
// GitHub can answer reads with the previous file for a moment after a write.
const STALE_WRITE_ATTEMPTS = 4
const STALE_WRITE_RETRY_DELAY_MS = 1_000

export const encodeGroupSettings = (settings: GroupSettings): Buffer =>
  Buffer.from(`${JSON.stringify(settings, null, 2)}\n`)

/** An imported world sets the group's version: a newer server would convert it for good. */
export async function withWorldVersion(settings: GroupSettings, worldFolder: string): Promise<GroupSettings> {
  return { ...settings, minecraftVersion: (await readWorldVersion(worldFolder)) ?? settings.minecraftVersion }
}

export async function readGroupSettings(client: GitHubClient, signal?: AbortSignal): Promise<GroupSettings | undefined> {
  const file = await readRepoFile(client, SETTINGS_LOCATION, signal)
  return file && (JSON.parse(file.content.toString('utf8')) as GroupSettings)
}

export async function requireGroupSettings(client: GitHubClient, signal?: AbortSignal): Promise<GroupSettings> {
  const settings = await readGroupSettings(client, signal)
  if (!settings) throw new Error(SETTINGS_MISSING_MESSAGE)
  return settings
}

// Git Data needs at least one commit, so the settings file goes in first through the Contents API.
export async function writeGroupSettings(client: GitHubClient, content: Buffer): Promise<string> {
  const current = await readRepoFile(client, SETTINGS_LOCATION)
  const written = await writeRepoFile(client, { ...SETTINGS_LOCATION, content, sha: current?.sha, message: SETTINGS_COMMIT_MESSAGE })
  return written.commitSha
}

export async function updateGroupSettings(repo: WorldRepo, change: Partial<GroupSettings>, credentials: GitHubCredentials): Promise<void> {
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  for (let attempt = 1; ; attempt++) {
    const current = await requireGroupSettings(client)
    try {
      await writeGroupSettings(client, encodeGroupSettings({ ...current, ...change }))
      return
    } catch (error) {
      if (!isWriteConflict(error) || attempt === STALE_WRITE_ATTEMPTS) throw error
      await delay(STALE_WRITE_RETRY_DELAY_MS)
    }
  }
}
