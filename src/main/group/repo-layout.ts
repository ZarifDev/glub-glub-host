import type { GroupSettings } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import { readRepoFile } from '../github/repo-file'

export const WORLD_BRANCH = 'main'
export const LOCK_BRANCH = 'lock'
export const SETTINGS_FILE = 'glub-glub-host.json'
export const LOCK_FILE = 'host.json'
export const WORLD_FOLDER = 'world'

export const SETTINGS_LOCATION = { path: SETTINGS_FILE, branch: WORLD_BRANCH }

export const encodeGroupSettings = (settings: GroupSettings): Buffer =>
  Buffer.from(`${JSON.stringify(settings, null, 2)}\n`)

export async function readGroupSettings(client: GitHubClient): Promise<GroupSettings | undefined> {
  const file = await readRepoFile(client, SETTINGS_LOCATION)
  return file && (JSON.parse(file.content.toString('utf8')) as GroupSettings)
}
