import { rm, stat } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import type { LastUpload } from '../../shared/contract'
import type { GitHubClient } from '../github/client'
import { downloadSnapshot, type SnapshotFiles } from '../github/snapshot-download'
import {
  createBranch,
  createOrphanCommit,
  createTree,
  downloadBlob,
  moveBranch,
  readBranchHead,
  readCommitAuthor,
  readCommitTree,
  type RemoteBlob,
  type TreeChange
} from '../github/git-data'
import { LOCK_BRANCH, WORLD_BRANCH, WORLD_FOLDER } from '../group/repo-layout'
import { runConcurrently } from '../storage/run-concurrently'
import { writeFileAtomic } from '../storage/stored-file'
import { moveSingleplayerPlayer, readSharedPlayerChanges } from '../world/singleplayer-player'
import { LEVEL_FILE } from '../world/world-files'
import { isWorldOpen } from '../world/world-lock'
import { bringWorldHome } from '../session/lan/lan-world-place'
import { saveConflictCopy } from './conflict-copy'
import { HashCache } from './hash-cache'
import type { LocalFile, LocalFiles } from './local-files'
import { stageFiles } from './staging'
import { totalSize, trackProgress, type SyncListener } from './transfer-progress'
import { findPushCandidates, uploadChangedFiles, type UploadRequest } from './upload-files'
import { isIgnoredPath, syncPathsFor, type SyncPaths } from './sync-paths'
import { decideSync, type SyncFacts } from './sync-decision'
import { loadSyncState, saveSyncState, type SyncState } from './sync-state'
import { findChanged, findRemoved } from './tree-diff'
import { backupWorld } from './world-backup'
import { repairFromPrevious } from './damaged-files'
import { isWorldPath, listLayoutFiles, localPathOf, type WorldLayout } from './world-layout'

const BYTES_PER_MEGABYTE = 1024 * 1024
// GitHub refuses blobs above 100 MB.
const MAX_FILE_MEGABYTES = 100
// Below this the per-file requests cost less than building the archive; above the size cap the archive carries too much.
const MIN_SNAPSHOT_FILES = 24
const MAX_SNAPSHOT_BYTES = 300 * BYTES_PER_MEGABYTE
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

/** A game is writing the world: it is sent once closed. */
const WORLD_STILL_OPEN_MESSAGE = 'Feche o mundo no Minecraft'

export class WorldStillOpenError extends Error {
  constructor() {
    super(WORLD_STILL_OPEN_MESSAGE)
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

/** Pauses the server's own saves while `task` copies files, and resumes them even if it fails. */
export type HoldSaves = <T>(task: () => Promise<T>) => Promise<T>

interface RemoteWorld {
  head?: string
  treeSha?: string
  blobs: Map<string, RemoteBlob>
}

export type { SyncListener }

export interface PushRequest extends UploadRequest {
  baseCommit: string | undefined
  message: string
}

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

/** Replaces the world branch with `files` in one parentless commit, only if nobody moved it from `baseCommit`. */
export async function pushFiles(request: PushRequest): Promise<string | undefined> {
  const { client, baseCommit, signal } = request
  assertUploadable(request.files)
  const remote = await readExpectedWorld(client, baseCommit, signal)
  const anchorCommit = baseCommit ?? (await readBranchHead(client, LOCK_BRANCH, signal))
  const uploaded = await uploadChangedFiles(request, remote.blobs, anchorCommit)
  const removed = findRemoved(request.files, remote.blobs).map((path): TreeChange => ({ path, sha: null }))
  if (uploaded.length === 0 && removed.length === 0) return baseCommit
  const treeSha = await createTree(client, [...removed, ...uploaded], remote.treeSha, signal)
  const commitSha = await createOrphanCommit(client, treeSha, request.message, signal)
  await assertWorldHead(client, baseCommit, signal)
  if (baseCommit === undefined) await createBranch(client, WORLD_BRANCH, commitSha, signal)
  else await moveBranch(client, WORLD_BRANCH, commitSha, signal)
  return commitSha
}

// A date of its own, so the hash cache never answers for these bytes with those of an earlier copy.
const builtFile = (content: Buffer): LocalFile => ({ size: content.length, mtimeMs: Date.now(), read: async () => content })

type PathScope = (repoPath: string) => boolean

const EVERY_PATH: PathScope = () => true
const SERVER_FILES_ONLY: PathScope = (repoPath) => !isWorldPath(repoPath)

async function assertClosed(worldDir: string): Promise<void> {
  if (await isWorldOpen(worldDir)) throw new WorldStillOpenError()
}

/** The world files differ from the last synced state; settings commits only touch files outside it. */
function isWorldChanged(remote: Map<string, RemoteBlob>, synced: Map<string, { sha: string }>): boolean {
  const worldOf = <File>(files: Map<string, File>): Map<string, File> =>
    new Map([...files].filter(([path]) => isWorldPath(path) && !isIgnoredPath(path)))
  const remoteWorld = worldOf(remote)
  const syncedWorld = worldOf(synced)
  return findChanged(remoteWorld, syncedWorld).length > 0 || findRemoved(remoteWorld, syncedWorld).length > 0
}

/** Many changed files come faster as one archive; if the archive fails, each file is still fetched on its own. */
async function openSnapshotFor(client: GitHubClient, remote: RemoteWorld, changedCount: number, signal: AbortSignal): Promise<SnapshotFiles | undefined> {
  const treeBytes = totalSize([...remote.blobs.values()])
  if (!remote.head || changedCount < MIN_SNAPSHOT_FILES || treeBytes > MAX_SNAPSHOT_BYTES) return undefined
  try {
    return await downloadSnapshot(client, remote.head, signal)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Arquivo único do mundo não baixado, baixando arquivo por arquivo', error)
    return undefined
  }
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
  // A different host may have sent a world since the settings-only inspection.
  if (isInScope === SERVER_FILES_ONLY && isWorldChanged(remote.blobs, cache.syncedShas())) throw new WorldChangedError()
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
  const snapshot = await openSnapshotFor(client, remote, changed.length, signal)
  try {
    await runConcurrently(
      changed,
      async (path, taskSignal) => {
        const blob = remoteBlobs.get(path)!
        const target = localPathOf(layout, path)
        const content = (await snapshot?.read(path, blob.sha)) ?? (await downloadBlob(client, blob.sha, taskSignal))
        taskSignal.throwIfAborted()
        if (isWorldPath(path)) await assertClosed(layout.worldDir)
        await writeFileAtomic(target, content)
        cache.remember(path, await stat(target), blob.sha)
        addDone(blob.size)
      },
      signal
    )
  } finally {
    await snapshot?.dispose()
  }
  signal.throwIfAborted()
  await assertClosed(layout.worldDir)
  await runConcurrently(findRemoved(remoteBlobs, local), async (path) => {
    if (isWorldPath(path)) await assertClosed(layout.worldDir)
    await rm(localPathOf(layout, path), { force: true })
  }, signal)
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
  /** Where the player wants the local backups; the group's own folder without it. */
  readBackupsDir?(): Promise<string>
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
    // A world lent to a game by a session cut short comes home before anything reads or replaces it.
    await bringWorldHome(await this.deps.resolveWorldDir())
    await this.assertWorldClosed()
    await this.repairDamaged(signal)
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
    await this.assertWorldClosed()
    const action = decideSync(facts)
    if (action === 'download') await this.pull(signal)
    if (action === 'keep-copy') return this.keepLocalCopyThenPull(signal)
    if (action === 'upload') await this.prepareUpload(facts, signal)
    return undefined
  }

  async pull(signal: AbortSignal): Promise<void> {
    await this.assertWorldClosed()
    if (await this.hasLocalChanges()) await this.backup()
    const cache = (await this.loadCache()).fork()
    const head = await pullFiles(this.deps.client, await this.layout(), cache, this.deps.listener, signal)
    await cache.save(this.paths.hashCache)
    await this.saveState({ baseCommit: head, hasUnsentChanges: false })
    this.cache = cache
  }

  /** An emptied file is never sent: it would replace the good one for the whole group. */
  private async repairDamaged(signal: AbortSignal): Promise<void> {
    const layout = await this.layout()
    const unrepaired = await repairFromPrevious(await listLayoutFiles(layout), (path) => localPathOf(layout, path))
    if (unrepaired.size === 0) return
    const cache = (await this.loadCache()).fork()
    await pullFiles(this.deps.client, layout, cache, this.deps.listener, signal, (path) => unrepaired.has(path))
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
      const staged = await stageFiles(findPushCandidates(live, cache, remote.blobs), this.paths.staging, signal)
      // A world open in a game carries its host inside level.dat; the copy sent must not.
      const shared = await readSharedPlayerChanges(layout.worldDir)
      const detached = [...shared].map(([path, content]) => [`${WORLD_FOLDER}/${path}`, builtFile(content)] as const)
      return new Map([...live, ...staged, ...detached])
    })
    const commit = await this.push(files, SNAPSHOT_COMMIT_TITLE, state, signal)
    await this.saveState({ baseCommit: commit, hasUnsentChanges: true })
    await this.dropStaging()
  }

  /** Staged copies serve one upload only: the next one stages again from scratch. */
  private async dropStaging(): Promise<void> {
    await rm(this.paths.staging, { recursive: true, force: true }).catch((error: unknown) => console.warn('Cópia de envio não apagada', error))
  }

  async pushFinal(signal: AbortSignal): Promise<void> {
    await this.assertWorldClosed()
    await this.repairDamaged(signal)
    // A world that was still open when its game ended carries the host inside level.dat.
    await this.detachSingleplayerPlayer()
    const state = await this.readState()
    const live = await listLayoutFiles(await this.layout())
    // Without level.dat nothing is sent, so there is nothing to copy either.
    const staged = live.has(LEVEL_PATH) ? await this.stageChanged(live, state, signal) : []
    await this.assertWorldClosed()
    const commit = await this.push(new Map([...live, ...staged]), FINAL_COMMIT_TITLE, state, signal)
    await this.saveState({ baseCommit: commit, hasUnsentChanges: false })
    if (live.has(LEVEL_PATH)) await this.dropStaging()
  }

  /** Copied aside before being checked again, so a world opened meanwhile never goes up half written. */
  private async stageChanged(live: LocalFiles, state: SyncState, signal: AbortSignal): Promise<LocalFiles> {
    const remote = await readExpectedWorld(this.deps.client, state.baseCommit, signal)
    return stageFiles(findPushCandidates(live, await this.loadCache(), remote.blobs), this.paths.staging, signal)
  }

  private async assertWorldClosed(): Promise<void> {
    await assertClosed(await this.deps.resolveWorldDir())
  }

  async backup(): Promise<void> {
    const chosen = (await this.deps.readBackupsDir?.()) ?? this.paths.backups
    // A chosen folder can be on a drive that is gone, and the world is about to be replaced.
    for (const backupsDir of new Set([chosen, this.paths.backups])) {
      try {
        await backupWorld(await this.deps.resolveWorldDir(), backupsDir, new Date(), await this.deps.readBackupLimit())
        return
      } catch (error) {
        console.warn('Backup local não feito', backupsDir, error)
      }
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
    const cache = (await this.loadCache()).fork()
    const head = await pullFiles(this.deps.client, await this.layout(), cache, this.deps.listener, signal, SERVER_FILES_ONLY)
    await cache.save(this.paths.hashCache)
    await this.saveState({ ...state, baseCommit: head })
    this.cache = cache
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
    const cache = (await this.loadCache()).fork()
    const { client, listener, playerName } = this.deps
    const message = `${title} por ${playerName}`
    const commit = await pushFiles({ client, files, cache, baseCommit: state.baseCommit, message, listener, signal })
    cache.retainWhere((path) => files.has(path))
    await cache.save(this.paths.hashCache)
    this.cache = cache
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
