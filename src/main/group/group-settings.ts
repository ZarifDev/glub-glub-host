import type { GroupSettings, WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { readRepoFile, writeRepoFile } from '../github/repo-file'
import { assertNoActiveHost } from '../session/host-lease'
import { SETTINGS_FILE, WORLD_BRANCH } from './repo-layout'

const SETTINGS_LOCATION = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
const SETTINGS_COMMIT_MESSAGE = 'Configuração do grupo'
const SETTINGS_MISSING_MESSAGE = 'Configuração do grupo não encontrada'

export const encodeGroupSettings = (settings: GroupSettings): Buffer =>
  Buffer.from(`${JSON.stringify(settings, null, 2)}\n`)

export async function readGroupSettings(client: GitHubClient): Promise<GroupSettings | undefined> {
  const file = await readRepoFile(client, SETTINGS_LOCATION)
  return file && (JSON.parse(file.content.toString('utf8')) as GroupSettings)
}

export async function requireGroupSettings(client: GitHubClient): Promise<GroupSettings> {
  const settings = await readGroupSettings(client)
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
  const current = await requireGroupSettings(client)
  await writeGroupSettings(client, encodeGroupSettings({ ...current, ...change }))
}
