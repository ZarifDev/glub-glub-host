import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { TransferProgress } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import {
  createBranch,
  createOrphanCommit,
  createTree,
  downloadBlob,
  moveBranch,
  readBranchHead,
  readCommitTree,
  uploadBlob,
  type RemoteBlob,
  type TreeChange
} from '../github/git-data'
import { WORLD_BRANCH, WORLD_FOLDER } from '../group/repo-layout'
import { pathExists, writeFileAtomic } from '../storage/stored-file'
import { LEVEL_FILE } from '../world/world-files'
import { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import { stageFiles } from './staging'
import { isIgnoredPath, syncPathsFor, type SyncPaths } from './sync-paths'
import { loadSyncState, planHostStart, saveSyncState, type HostStart, type SyncState } from './sync-state'
import { findChanged, findRemoved } from './tree-diff'
import { backupWorld } from './world-backup'
import { listLayoutFiles, localPathOf, type WorldLayout } from './world-layout'

const TRANSFER_CONCURRENCY = 6
const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub refuses blobs above 100 MB.
const MAX_FILE_MEGABYTES = 100
// GitHub's secondary limit allows 80 content writes per minute; this pace stays at 75.
const BLOB_UPLOAD_INTERVAL_MS = 800
const WORLD_CHANGED_MESSAGE = 'O mundo mudou no GitHub'
const WORLD_MISSING_MESSAGE = 'Mundo não encontrado na pasta do Minecraft'
const LEVEL_PATH = `${WORLD_FOLDER}/${LEVEL_FILE}`
const SNAPSHOT_COMMIT_TITLE = 'Cópia automática'
const FINAL_COMMIT_TITLE = 'Mundo salvo'

const fileTooLargeMessage = (path: string): string => `${path} passa de ${MAX_FILE_MEGABYTES} MB`

export class WorldChangedError extends Error {
  constructor() {
    super(WORLD_CHANGED_MESSAGE)
  }
}

/** The local world lost its level.dat (deleted, moved or a new saves folder): sending it would erase the real one. */
export class WorldMissingError extends Error {
  constructor() {
    super(WORLD_MISSING_MESSAGE)
  }
}

/** Retrying never helps: the remote moved on, or there is no local world to send. */
export const isUnsendableWorld = (error: unknown): boolean => error instanceof WorldChangedError || error instanceof WorldMissingError

export interface SyncListener {
  onProgress(progress: TransferProgress): void
  onRateLimitWait(): void
}

/** Pauses the server's own saves while `task` copies files, and resumes them even if it fails. */
export type HoldSaves = <T>(task: () => Promise<T>) => Promise<T>

interface RemoteWorld {
  head?: string
  treeSha?: string
  blobs: Map<string, RemoteBlob>
}

export interface PushRequest {
  client: GitHubClient
  files: LocalFiles
  cache: HashCache
  baseCommit: string | undefined
  message: string
  listener: SyncListener
  signal: AbortSignal
}

/** Every worker stops at the first failure instead of finishing its queue. */
async function runConcurrently<T>(items: T[], task: (item: T, signal: AbortSignal) => Promise<void>, signal: AbortSignal): Promise<void> {
  const stopAll = new AbortController()
  const forwardAbort = (): void => stopAll.abort(signal.reason)
  signal.addEventListener('abort', forwardAbort, { once: true })
  let nextIndex = 0
  let firstError: unknown
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length && !stopAll.signal.aborted) await task(items[nextIndex++], stopAll.signal)
  }
  const failFast = (error: unknown): void => {
    firstError ??= error
    stopAll.abort(error)
  }
  try {
    await Promise.all(Array.from({ length: Math.min(TRANSFER_CONCURRENCY, items.length) }, () => worker().catch(failFast)))
  } finally {
    signal.removeEventListener('abort', forwardAbort)
  }
  if (firstError !== undefined) throw firstError
  signal.throwIfAborted()
}

function trackProgress(totalBytes: number, onProgress: (progress: TransferProgress) => void): (bytes: number) => void {
  let doneBytes = 0
  onProgress({ doneBytes, totalBytes })
  return (bytes) => {
    doneBytes += bytes
    onProgress({ doneBytes, totalBytes })
  }
}

function createUploadPacer(): (signal: AbortSignal) => Promise<void> {
  let nextSlot = 0
  return (signal) => {
    const now = Date.now()
    const waitMs = Math.max(nextSlot - now, 0)
    nextSlot = Math.max(nextSlot, now) + BLOB_UPLOAD_INTERVAL_MS
    return delay(waitMs, undefined, { signal })
  }
}

const totalSize = (files: LocalFiles): number => [...files.values()].reduce((sum, file) => sum + file.size, 0)

function assertUploadable(files: LocalFiles): void {
  for (const [path, file] of files) {
    if (file.size > MAX_FILE_MEGABYTES * BYTES_PER_MEGABYTE) throw new Error(fileTooLargeMessage(path))
  }
}

async function readWorldAt(client: GitHubClient, head: string | undefined, signal: AbortSignal): Promise<RemoteWorld> {
  if (!head) return { blobs: new Map() }
  const tree = await readCommitTree(client, head, signal)
  return { head, treeSha: tree.treeSha, blobs: tree.blobs }
}

const readRemoteWorld = async (client: GitHubClient, signal: AbortSignal): Promise<RemoteWorld> =>
  readWorldAt(client, await readBranchHead(client, WORLD_BRANCH, signal), signal)

/** Checks the head before reading the tree, so a moved branch costs one request. */
async function readExpectedWorld(client: GitHubClient, baseCommit: string | undefined, signal: AbortSignal): Promise<RemoteWorld> {
  if ((await readBranchHead(client, WORLD_BRANCH, signal)) !== baseCommit) throw new WorldChangedError()
  return readWorldAt(client, baseCommit, signal)
}

/** Files whose content may differ from the remote; the rest are known equal without reading them. */
function findPushCandidates(files: LocalFiles, cache: HashCache, remoteBlobs: Map<string, RemoteBlob>): LocalFiles {
  return new Map([...files].filter(([path, file]) => cache.peek(path, file) !== remoteBlobs.get(path)?.sha))
}

async function uploadCandidates(request: PushRequest, remoteBlobs: Map<string, RemoteBlob>): Promise<TreeChange[]> {
  const { client, cache, listener } = request
  const candidates = findPushCandidates(request.files, cache, remoteBlobs)
  const addDone = trackProgress(totalSize(candidates), listener.onProgress)
  const pace = createUploadPacer()
  const changes: TreeChange[] = []
  await runConcurrently(
    [...candidates],
    async ([path, file], signal) => {
      const resolved = await cache.resolve(path, file)
      if (remoteBlobs.get(path)?.sha !== resolved.sha) {
        await pace(signal)
        const content = resolved.content ?? (await file.read())
        changes.push({ path, sha: await uploadBlob(client, content, signal, listener.onRateLimitWait) })
      }
      addDone(file.size)
    },
    request.signal
  )
  return changes
}

/** Replaces the world branch with `files` in one parentless commit, only if nobody moved it from `baseCommit`. */
export async function pushFiles(request: PushRequest): Promise<string | undefined> {
  const { client, baseCommit, signal } = request
  assertUploadable(request.files)
  const remote = await readExpectedWorld(client, baseCommit, signal)
  const uploaded = await uploadCandidates(request, remote.blobs)
  const removed = findRemoved(request.files, remote.blobs).map((path): TreeChange => ({ path, sha: null }))
  if (uploaded.length === 0 && removed.length === 0) return baseCommit
  const treeSha = await createTree(client, [...removed, ...uploaded], remote.treeSha, signal)
  const commitSha = await createOrphanCommit(client, treeSha, request.message, signal)
  if ((await readBranchHead(client, WORLD_BRANCH, signal)) !== baseCommit) throw new WorldChangedError()
  if (baseCommit === undefined) await createBranch(client, WORLD_BRANCH, commitSha, signal)
  else await moveBranch(client, WORLD_BRANCH, commitSha, signal)
  return commitSha
}

async function pullFiles(
  client: GitHubClient,
  layout: WorldLayout,
  cache: HashCache,
  listener: SyncListener,
  signal: AbortSignal
): Promise<string | undefined> {
  const remote = await readRemoteWorld(client, signal)
  const remoteBlobs = new Map([...remote.blobs].filter(([path]) => !isIgnoredPath(path)))
  const local = await listLayoutFiles(layout)
  const localShas = new Map<string, { sha: string }>()
  for (const [path, file] of local) {
    if (remoteBlobs.has(path)) localShas.set(path, { sha: (await cache.resolve(path, file)).sha })
  }
  const changed = findChanged(remoteBlobs, localShas)
  const addDone = trackProgress(
    changed.reduce((sum, path) => sum + remoteBlobs.get(path)!.size, 0),
    listener.onProgress
  )
  await runConcurrently(
    changed,
    async (path, taskSignal) => {
      const blob = remoteBlobs.get(path)!
      const target = localPathOf(layout, path)
      await writeFileAtomic(target, await downloadBlob(client, blob.sha, taskSignal))
      cache.remember(path, await stat(target), blob.sha)
      addDone(blob.size)
    },
    signal
  )
  await Promise.all(findRemoved(remoteBlobs, local).map((path) => rm(localPathOf(layout, path), { force: true })))
  cache.retainOnly(new Set(remoteBlobs.keys()))
  return remote.head
}

export interface WorldSyncDeps {
  client: GitHubClient
  serverDir: string
  playerName: string
  listener: SyncListener
  resolveWorldDir(): Promise<string>
  readBackupLimit(): Promise<number>
}

/** The local world's link to the world branch, recorded in the sync state so no path can push an older world. */
export class WorldSync {
  private readonly paths: SyncPaths
  private cache?: HashCache

  constructor(private readonly deps: WorldSyncDeps) {
    this.paths = syncPathsFor(deps.serverDir)
  }

  async hasUnsentChanges(): Promise<boolean> {
    return (await this.readState()).hasUnsentChanges
  }

  async planStart(signal: AbortSignal): Promise<HostStart> {
    const hasLocalWorld = await pathExists(join(await this.deps.resolveWorldDir(), LEVEL_FILE))
    return planHostStart(await this.readState(), await readBranchHead(this.deps.client, WORLD_BRANCH, signal), hasLocalWorld)
  }

  async pull(signal: AbortSignal): Promise<void> {
    if (await this.hasUnsentChanges()) await this.backup()
    const cache = await this.loadCache()
    const head = await pullFiles(this.deps.client, await this.layout(), cache, this.deps.listener, signal)
    await cache.save(this.paths.hashCache)
    await this.saveState({ baseCommit: head, hasUnsentChanges: false })
  }

  async markServerStarted(): Promise<void> {
    await this.saveState({ ...(await this.readState()), hasUnsentChanges: true })
  }

  /** Only the copy into staging runs with saves held; the upload happens after the server resumes saving. */
  async pushSnapshot(holdSaves: HoldSaves, signal: AbortSignal): Promise<void> {
    const state = await this.readState()
    const cache = await this.loadCache()
    const remote = await readExpectedWorld(this.deps.client, state.baseCommit, signal)
    const layout = await this.layout()
    const files = await holdSaves(async () => {
      const live = await listLayoutFiles(layout)
      const staged = await stageFiles(findPushCandidates(live, cache, remote.blobs), this.paths.staging)
      return new Map([...live, ...staged])
    })
    const commit = await this.push(files, SNAPSHOT_COMMIT_TITLE, state, signal)
    await this.saveState({ baseCommit: commit, hasUnsentChanges: true })
  }

  async pushFinal(signal: AbortSignal): Promise<void> {
    const state = await this.readState()
    const commit = await this.push(await listLayoutFiles(await this.layout()), FINAL_COMMIT_TITLE, state, signal)
    await this.saveState({ baseCommit: commit, hasUnsentChanges: false })
  }

  async backup(): Promise<void> {
    try {
      await backupWorld(await this.deps.resolveWorldDir(), this.paths.backups, new Date(), await this.deps.readBackupLimit())
    } catch (error) {
      console.warn('Backup local não feito', error)
    }
  }

  private async push(files: LocalFiles, title: string, state: SyncState, signal: AbortSignal): Promise<string | undefined> {
    if (!files.has(LEVEL_PATH)) {
      // Nothing is left to send, so the group is no longer held waiting for it.
      await this.saveState({ ...state, hasUnsentChanges: false })
      throw new WorldMissingError()
    }
    const cache = await this.loadCache()
    const { client, listener, playerName } = this.deps
    const message = `${title} por ${playerName}`
    const commit = await pushFiles({ client, files, cache, baseCommit: state.baseCommit, message, listener, signal })
    await cache.save(this.paths.hashCache)
    return commit
  }

  private async layout(): Promise<WorldLayout> {
    return { serverDir: this.deps.serverDir, worldDir: await this.deps.resolveWorldDir() }
  }

  private async loadCache(): Promise<HashCache> {
    this.cache ??= await HashCache.load(this.paths.hashCache)
    return this.cache
  }

  private readState(): Promise<SyncState> {
    return loadSyncState(this.paths.syncState)
  }

  private saveState(state: SyncState): Promise<void> {
    return saveSyncState(this.paths.syncState, state)
  }
}
