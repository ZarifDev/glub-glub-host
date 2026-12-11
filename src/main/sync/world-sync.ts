import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { LastUpload, TransferProgress } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import {
  createBranch,
  createOrphanCommit,
  createTree,
  downloadBlob,
  moveBranch,
  readBranchHead,
  readCommitAuthor,
  readCommitTree,
  uploadBlob,
  type RemoteBlob,
  type TreeChange
} from '../github/git-data'
import { WORLD_BRANCH, WORLD_FOLDER } from '../group/repo-layout'
import { pathExists, writeFileAtomic } from '../storage/stored-file'
import { moveSingleplayerPlayer } from '../world/singleplayer-player'
import { LEVEL_FILE } from '../world/world-files'
import { saveConflictCopy } from './conflict-copy'
import { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import { stageFiles } from './staging'
import { isIgnoredPath, syncPathsFor, type SyncPaths } from './sync-paths'
import { decideSync, type SyncFacts } from './sync-decision'
import { loadSyncState, saveSyncState, type SyncState } from './sync-state'
import { findChanged, findRemoved } from './tree-diff'
import { backupWorld } from './world-backup'
import { isWorldPath, listLayoutFiles, localPathOf, type WorldLayout } from './world-layout'

const TRANSFER_CONCURRENCY = 6
const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub refuses blobs above 100 MB.
const MAX_FILE_MEGABYTES = 100
// GitHub's secondary limit allows 80 content writes per minute; this pace stays at 75.
const BLOB_UPLOAD_INTERVAL_MS = 800
// GitHub can answer reads with the previous head for a moment after a write.
const STALE_HEAD_REREADS = 3
const STALE_HEAD_REREAD_DELAY_MS = 1_000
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

async function assertWorldHead(client: GitHubClient, baseCommit: string | undefined, signal: AbortSignal): Promise<void> {
  for (let reread = 0; (await readBranchHead(client, WORLD_BRANCH, signal)) !== baseCommit; reread++) {
    if (reread === STALE_HEAD_REREADS) throw new WorldChangedError()
    await delay(STALE_HEAD_REREAD_DELAY_MS, undefined, { signal })
  }
}

/** Checks the head before reading the tree, so a moved branch never costs a tree read. */
async function readExpectedWorld(client: GitHubClient, baseCommit: string | undefined, signal: AbortSignal): Promise<RemoteWorld> {
  await assertWorldHead(client, baseCommit, signal)
  return readWorldAt(client, baseCommit, signal)
}

/** Files the remote lacks or may hold differently; the rest are known equal without reading them. */
function findPushCandidates(files: LocalFiles, cache: HashCache, remoteBlobs: Map<string, RemoteBlob>): LocalFiles {
  return new Map(
    [...files].filter(([path, file]) => {
      const remoteSha = remoteBlobs.get(path)?.sha
      // Without the first test a new file with nothing cached would compare undefined to undefined and never go.
      return remoteSha === undefined || cache.peek(path, file) !== remoteSha
    })
  )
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
  await assertWorldHead(client, baseCommit, signal)
  if (baseCommit === undefined) await createBranch(client, WORLD_BRANCH, commitSha, signal)
  else await moveBranch(client, WORLD_BRANCH, commitSha, signal)
  return commitSha
}

type PathScope = (repoPath: string) => boolean

const EVERY_PATH: PathScope = () => true
const SERVER_FILES_ONLY: PathScope = (repoPath) => !isWorldPath(repoPath)

/** The world files differ from the last synced state; settings commits only touch files outside it. */
function isWorldChanged(remote: Map<string, RemoteBlob>, synced: Map<string, { sha: string }>): boolean {
  const worldOf = <File>(files: Map<string, File>): Map<string, File> =>
    new Map([...files].filter(([path]) => isWorldPath(path) && !isIgnoredPath(path)))
  const remoteWorld = worldOf(remote)
  const syncedWorld = worldOf(synced)
  return findChanged(remoteWorld, syncedWorld).length > 0 || findRemoved(remoteWorld, syncedWorld).length > 0
}

async function pullFiles(
  client: GitHubClient,
  layout: WorldLayout,
  cache: HashCache,
  listener: SyncListener,
  signal: AbortSignal,
  isInScope: PathScope = EVERY_PATH
): Promise<string | undefined> {
  const remote = await readRemoteWorld(client, signal)
  const remoteBlobs = new Map([...remote.blobs].filter(([path]) => !isIgnoredPath(path) && isInScope(path)))
  const local = new Map([...(await listLayoutFiles(layout))].filter(([path]) => isInScope(path)))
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
  cache.retainWhere((path) => remoteBlobs.has(path) || !isInScope(path))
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

export interface WorldInspection {
  facts: SyncFacts
  worldBytes: number
  lastUpload?: LastUpload
}

/** The local world's link to the world branch, recorded in the sync state so no path can push an older world. */
export class WorldSync {
  private readonly paths: SyncPaths
  private cache?: HashCache
  private lastUpload?: { commit: string; upload: LastUpload }

  constructor(private readonly deps: WorldSyncDeps) {
    this.paths = syncPathsFor(deps.serverDir)
  }

  async hasUnsentChanges(): Promise<boolean> {
    return (await this.readState()).hasUnsentChanges
  }

  /** Reads the remote tree only when the branch moved or there is no local world, so a quiet check costs one 304. */
  async inspect(signal: AbortSignal): Promise<WorldInspection> {
    const { client } = this.deps
    const state = await this.readState()
    const head = await readBranchHead(client, WORLD_BRANCH, signal)
    const local = await listLayoutFiles(await this.layout())
    const hasLocalWorld = local.has(LEVEL_PATH)
    const isRemoteMoved = head !== state.baseCommit
    const remote = isRemoteMoved || !hasLocalWorld ? await readWorldAt(client, head, signal) : undefined
    const cache = await this.loadCache()
    const facts: SyncFacts = {
      hasLocalWorld,
      hasRemoteWorld: remote ? remote.blobs.has(LEVEL_PATH) : true,
      isLocalChanged: state.hasUnsentChanges || !(await cache.isUnchanged(local)),
      isRemoteMoved,
      isRemoteWorldChanged: remote !== undefined && isWorldChanged(remote.blobs, cache.syncedShas())
    }
    const worldBytes = [...local].filter(([path]) => isWorldPath(path)).reduce((sum, [, file]) => sum + file.size, 0)
    return { facts, worldBytes, lastUpload: await this.describeUpload(head, signal) }
  }

  /**
   * Leaves the local world ready to be the newest one: downloaded when only the remote changed, kept aside
   * as a copy when both did. Returns the copy's folder name in that case.
   */
  async reconcile(facts: SyncFacts, signal: AbortSignal): Promise<string | undefined> {
    const action = decideSync(facts)
    if (action === 'download') await this.pull(signal)
    if (action === 'keep-copy') return this.keepLocalCopyThenPull(signal)
    if (action === 'upload') await this.prepareUpload(facts, signal)
    return undefined
  }

  async pull(signal: AbortSignal): Promise<void> {
    if (await this.hasLocalChanges()) await this.backup()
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

  private async hasLocalChanges(): Promise<boolean> {
    const state = await this.readState()
    if (state.hasUnsentChanges) return true
    return !(await (await this.loadCache()).isUnchanged(await listLayoutFiles(await this.layout())))
  }

  /** `pull` backs up the local changes too, so the copy is never the only place they live. */
  private async keepLocalCopyThenPull(signal: AbortSignal): Promise<string> {
    const copy = await saveConflictCopy(await this.deps.resolveWorldDir(), new Date())
    await this.pull(signal)
    return copy
  }

  /** A settings-only commit moved the branch: take its server files, keep the local world, and push on top of it. */
  private async prepareUpload(facts: SyncFacts, signal: AbortSignal): Promise<void> {
    if (facts.isRemoteMoved) await this.pullServerFiles(signal)
    await this.detachSingleplayerPlayer()
  }

  /** A damaged level.dat must not block the upload; the world still goes up as it is. */
  async detachSingleplayerPlayer(): Promise<void> {
    try {
      await moveSingleplayerPlayer(await this.deps.resolveWorldDir())
    } catch (error) {
      console.warn('Jogador do singleplayer não movido para playerdata', error)
    }
  }

  private async pullServerFiles(signal: AbortSignal): Promise<void> {
    const state = await this.readState()
    const cache = await this.loadCache()
    const head = await pullFiles(this.deps.client, await this.layout(), cache, this.deps.listener, signal, SERVER_FILES_ONLY)
    await cache.save(this.paths.hashCache)
    await this.saveState({ ...state, baseCommit: head })
  }

  private async describeUpload(head: string | undefined, signal: AbortSignal): Promise<LastUpload | undefined> {
    if (!head) return undefined
    if (this.lastUpload?.commit !== head) {
      const author = await readCommitAuthor(this.deps.client, head, signal)
      this.lastUpload = { commit: head, upload: { at: author.date, by: author.name } }
    }
    return this.lastUpload.upload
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
    cache.retainWhere((path) => files.has(path))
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
