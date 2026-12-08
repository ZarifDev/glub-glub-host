import type { CreateGroupRequest, GroupInvite } from '../../shared/contract'
import { gitBlobSha } from '../github/git-blob-sha'
import { createOrphanCommit, createTree } from '../github/git-data'
import { GitHubClient, GitHubError } from '../github/github-client'
import { isWriteConflict, readRepoFile, writeRepoFile } from '../github/repo-file'
import { inMemoryFile, listLocalFiles } from '../session/local-files'
import { pushFiles } from '../session/world-sync'
import { LOCK_BRANCH, SETTINGS_FILE, WORLD_BRANCH, WORLD_FOLDER } from './repo-layout'

const HTTP_UNAUTHORIZED = 401
const HTTP_FORBIDDEN = 403
const HTTP_NOT_FOUND = 404
const HTTP_CONFLICT = 409

const hasStatus = (error: unknown, ...statuses: number[]): boolean =>
  error instanceof GitHubError && statuses.includes(error.status)

async function confirmReadAccess(client: GitHubClient): Promise<void> {
  try {
    await client.requestJson('GET', '')
  } catch (error) {
    if (hasStatus(error, HTTP_UNAUTHORIZED)) throw new Error('Token inválido ou expirado', { cause: error })
    if (hasStatus(error, HTTP_FORBIDDEN, HTTP_NOT_FOUND)) throw new Error('Repositório não encontrado', { cause: error })
    throw error
  }
}

// An unreferenced blob is garbage-collected by GitHub, so this write leaves nothing behind.
async function confirmWriteAccess(client: GitHubClient): Promise<void> {
  try {
    await client.requestJson('POST', '/git/blobs', { content: '', encoding: 'utf-8' })
  } catch (error) {
    if (hasStatus(error, HTTP_FORBIDDEN, HTTP_NOT_FOUND)) throw new Error('Token sem permissão de escrita', { cause: error })
    // An empty repository rejects Git Data calls; createGroup's first write reports missing permission instead.
    if (hasStatus(error, HTTP_CONFLICT)) return
    throw error
  }
}

export async function verifyGroupAccess(invite: GroupInvite): Promise<void> {
  const client = new GitHubClient(invite)
  await confirmReadAccess(client)
  await confirmWriteAccess(client)
}

// Git Data needs at least one commit, so the settings file goes in first through the Contents API.
async function writeSettings(client: GitHubClient, content: Buffer): Promise<void> {
  const location = { path: SETTINGS_FILE, branch: WORLD_BRANCH }
  try {
    const current = await readRepoFile(client, location)
    await writeRepoFile(client, { ...location, content, sha: current?.sha, message: 'Configuração do grupo' })
  } catch (error) {
    if (hasStatus(error, HTTP_FORBIDDEN)) throw new Error('Token sem permissão de escrita', { cause: error })
    throw error
  }
}

// Orphan branch holding only the settings blob: Git Data rejects an empty tree, and a world-free
// lock history keeps heartbeat commits from pinning old world blobs.
async function createLockBranch(client: GitHubClient, settingsContent: Buffer): Promise<void> {
  const treeSha = await createTree(client, [{ path: SETTINGS_FILE, sha: gitBlobSha(settingsContent) }])
  const commitSha = await createOrphanCommit(client, treeSha, 'Trava do servidor')
  try {
    await client.requestJson('POST', '/git/refs', { ref: `refs/heads/${LOCK_BRANCH}`, sha: commitSha })
  } catch (error) {
    if (isWriteConflict(error)) return
    throw error
  }
}

export async function createGroup(request: CreateGroupRequest): Promise<void> {
  await verifyGroupAccess(request.invite)
  const client = new GitHubClient(request.invite)
  const settingsContent = Buffer.from(`${JSON.stringify(request.settings, null, 2)}\n`)
  await writeSettings(client, settingsContent)
  const files = request.importWorldFrom
    ? await listLocalFiles(request.importWorldFrom, `${WORLD_FOLDER}/`)
    : new Map()
  files.set(SETTINGS_FILE, inMemoryFile(settingsContent))
  await pushFiles(client, files, 'Grupo criado')
  await createLockBranch(client, settingsContent)
}
