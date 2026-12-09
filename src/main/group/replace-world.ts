import { access } from 'node:fs/promises'
import { join } from 'node:path'
import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { createBranch, readBranchHead } from '../github/git-data'
import { assertNoActiveHost, importWorld } from './create-group'
import { encodeGroupSettings, readGroupSettings, WORLD_BRANCH } from './repo-layout'

const LEVEL_FILE = 'level.dat'
const NOT_A_WORLD_MESSAGE = 'A pasta não é um mundo (falta level.dat)'
const SETTINGS_MISSING_MESSAGE = 'Configuração do grupo não encontrada'
const TIME_PAD_LENGTH = 2

const pad = (value: number): string => String(value).padStart(TIME_PAD_LENGTH, '0')

export const backupBranchName = (moment: Date): string =>
  `backup-${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}-${pad(moment.getHours())}${pad(moment.getMinutes())}`

async function assertIsWorldFolder(folder: string): Promise<void> {
  try {
    await access(join(folder, LEVEL_FILE))
  } catch (error) {
    throw new Error(NOT_A_WORLD_MESSAGE, { cause: error })
  }
}

/** The previous world stays reachable in a backup branch, since the world branch is rewritten from scratch. */
export async function replaceWorld(repo: WorldRepo, folder: string, credentials: GitHubCredentials): Promise<void> {
  await assertIsWorldFolder(folder)
  const signal = new AbortController().signal
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const settings = await readGroupSettings(client)
  if (!settings) throw new Error(SETTINGS_MISSING_MESSAGE)
  const currentHead = await readBranchHead(client, WORLD_BRANCH, signal)
  if (currentHead) await createBranch(client, backupBranchName(new Date()), currentHead, signal)
  await importWorld(client, folder, encodeGroupSettings(settings), signal)
}
