import { access } from 'node:fs/promises'
import { join } from 'node:path'
import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { createOrphanCommit, createTree, moveBranch, readBranchHead, readCommitTree, type TreeChange } from '../github/git-data'
import { LEVEL_FILE } from '../world/world-files'
import { backUpWorldBranch } from './backup-branches'
import { assertNoActiveHost, importWorld } from './create-group'
import { encodeGroupSettings, readGroupSettings, WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const NOT_A_WORLD_MESSAGE = `A pasta não é um mundo (falta ${LEVEL_FILE})`
const SETTINGS_MISSING_MESSAGE = 'Configuração do grupo não encontrada'
const DELETE_COMMIT_MESSAGE = 'Mundo apagado'

async function assertIsWorldFolder(folder: string): Promise<void> {
  try {
    await access(join(folder, LEVEL_FILE))
  } catch (error) {
    throw new Error(NOT_A_WORLD_MESSAGE, { cause: error })
  }
}

/** The previous world stays reachable in a backup branch, since the world branch is rewritten from scratch. */
export async function replaceWorld(repo: WorldRepo, folder: string, credentials: GitHubCredentials, backupLimit: number): Promise<void> {
  await assertIsWorldFolder(folder)
  const signal = new AbortController().signal
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const settings = await readGroupSettings(client)
  if (!settings) throw new Error(SETTINGS_MISSING_MESSAGE)
  await backUpWorldBranch(client, backupLimit, signal)
  await importWorld(client, folder, encodeGroupSettings(settings), signal)
}

/** Leaves the repository without `world/`, so the next host starts a new world; the old one goes to a backup branch. */
export async function deleteWorld(repo: WorldRepo, credentials: GitHubCredentials, backupLimit: number): Promise<void> {
  const signal = new AbortController().signal
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const head = await readBranchHead(client, WORLD_BRANCH, signal)
  if (!head) return
  const { treeSha, blobs } = await readCommitTree(client, head, signal)
  const removed = [...blobs.keys()]
    .filter((path) => path.startsWith(`${WORLD_FOLDER}/`))
    .map((path): TreeChange => ({ path, sha: null }))
  if (removed.length === 0) return
  await backUpWorldBranch(client, backupLimit, signal)
  const commit = await createOrphanCommit(client, await createTree(client, removed, treeSha, signal), DELETE_COMMIT_MESSAGE, signal)
  await moveBranch(client, WORLD_BRANCH, commit, signal)
}
