import { rm } from 'node:fs/promises'
import type { LastUpload } from '../../shared/contract'
import type { GroupStorage } from '../group-storage/group-storage'
import { WORLD_BRANCH, WORLD_FOLDER } from '../group/repo-layout'
import { bringWorldHome } from '../session/lan/lan-world-place'
import { moveSingleplayerPlayer } from '../world/singleplayer-player'
import { LEVEL_FILE } from '../world/world-files'
import type { StoredVersion } from './blob-reader'
import { saveConflictCopy } from './conflict-copy'
import { repairFromPrevious } from './damaged-files'
import { HashCache } from './hash-cache'
import type { LocalFiles } from './local-files'
import { pullFiles, SERVER_FILES_ONLY, type PathScope } from './pull-files'
import { pushFiles } from './push-files'
import { isWorldChanged, readExpectedWorld, readWorldAt } from './remote-world'
import { SectorMaps } from './sector-maps'
import { stageFiles } from './staging'
import { decideSync, type SyncFacts } from './sync-decision'
import { syncPathsFor, type SyncPaths } from './sync-paths'
import { loadSyncState, saveSyncState, type SyncState } from './sync-state'
import type { SyncListener } from './transfer-progress'
import { findPushCandidates } from './upload-files'
import { backupWorld } from './world-backup'
import { assertWorldClosed, WorldMissingError } from './world-errors'
import { isWorldPath, listLayoutFiles, localPathOf, type WorldLayout } from './world-layout'

const LEVEL_PATH = `${WORLD_FOLDER}/${LEVEL_FILE}`
const FINAL_COMMIT_TITLE = 'Mundo salvo'

export interface WorldSyncDeps {
  storage: GroupStorage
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
  private sectorMaps?: SectorMaps
  private lastUpload?: { commit: string; upload: LastUpload }

  constructor(private readonly deps: WorldSyncDeps) {
    this.paths = syncPathsFor(deps.serverDir)
  }

  async hasUnsentChanges(): Promise<boolean> {
    return (await this.readState()).hasUnsentChanges
  }

  /** Reads the remote tree only when the branch moved or there is no local world, so a quiet check costs one 304. */
  async inspect(signal: AbortSignal): Promise<WorldInspection> {
    const { storage } = this.deps
    // A world lent to a game by a session cut short comes home before anything reads or replaces it.
    await bringWorldHome(await this.deps.resolveWorldDir())
    await this.assertWorldClosed()
    await this.repairDamaged(signal)
    const state = await this.readState()
    const [head, local] = await Promise.all([storage.readHead(WORLD_BRANCH, signal), listLayoutFiles(await this.layout())])
    const hasLocalWorld = local.has(LEVEL_PATH)
    const isRemoteMoved = head !== state.baseCommit
    const remote = isRemoteMoved || !hasLocalWorld ? await readWorldAt(storage, head, signal) : undefined
    const cache = await this.loadCache()
    const facts: SyncFacts = {
      hasLocalWorld,
      hasRemoteWorld: remote ? remote.blobs.has(LEVEL_PATH) : true,
      isLocalChanged: state.hasUnsentChanges || !(await cache.isUnchanged(local, signal)),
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
    if (await this.hasLocalChanges()) await this.backup(signal)
    const cache = (await this.loadCache()).fork()
    const head = await this.pullInto(cache, signal)
    await this.saveMemory(cache)
    await this.saveState({ baseCommit: head, hasUnsentChanges: false })
  }

  /** An emptied file is never sent: it would replace the good one for the whole group. */
  private async repairDamaged(signal: AbortSignal): Promise<void> {
    const layout = await this.layout()
    const unrepaired = await repairFromPrevious(await listLayoutFiles(layout), (path) => localPathOf(layout, path))
    if (unrepaired.size === 0) return
    const cache = (await this.loadCache()).fork()
    await this.pullInto(cache, signal, (path) => unrepaired.has(path))
  }

  /** Answers whether the world was already owed, from before this server. */
  async markServerStarted(): Promise<boolean> {
    const state = await this.readState()
    if (!state.hasUnsentChanges) await this.saveState({ ...state, hasUnsentChanges: true })
    return state.hasUnsentChanges
  }

  /** For a server that ended before opening the world. A file changed after all is still found by its date. */
  async forgetServerStart(): Promise<void> {
    await this.saveState({ ...(await this.readState()), hasUnsentChanges: false })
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
    try {
      const remote = live.has(LEVEL_PATH) ? await readExpectedWorld(this.deps.storage, state.baseCommit, signal) : undefined
      const staged = remote ? await this.stageChanged(live, remote, signal) : []
      await this.assertWorldClosed()
      const commit = await this.push(new Map([...live, ...staged]), FINAL_COMMIT_TITLE, state, signal, remote)
      await this.saveState({ baseCommit: commit, hasUnsentChanges: false })
    } finally {
      if (live.has(LEVEL_PATH)) await this.dropStaging()
    }
  }

  /** Copied aside before being checked again, so a world opened meanwhile never goes up half written. */
  private async stageChanged(live: LocalFiles, remote: StoredVersion, signal: AbortSignal): Promise<LocalFiles> {
    return stageFiles(findPushCandidates(live, await this.loadCache(), remote.blobs), this.paths.staging, signal)
  }

  private async assertWorldClosed(): Promise<void> {
    await assertWorldClosed(await this.deps.resolveWorldDir())
  }

  async backup(signal?: AbortSignal): Promise<void> {
    const chosen = (await this.deps.readBackupsDir?.()) ?? this.paths.backups
    // A chosen folder can be on a drive that is gone, and the world is about to be replaced.
    for (const backupsDir of new Set([chosen, this.paths.backups])) {
      try {
        await backupWorld(await this.deps.resolveWorldDir(), backupsDir, new Date(), await this.deps.readBackupLimit(), signal)
        return
      } catch (error) {
        if (signal?.aborted) throw error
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
    const head = await this.pullInto(cache, signal, SERVER_FILES_ONLY)
    await this.saveMemory(cache)
    await this.saveState({ ...state, baseCommit: head })
  }

  private async describeUpload(head: string | undefined, signal: AbortSignal): Promise<LastUpload | undefined> {
    if (!head) return undefined
    if (this.lastUpload?.commit !== head) {
      const author = await this.deps.storage.readAuthor(head, signal)
      this.lastUpload = { commit: head, upload: { at: author.date, by: author.name } }
    }
    return this.lastUpload.upload
  }

  private async push(files: LocalFiles, title: string, state: SyncState, signal: AbortSignal, remote?: StoredVersion): Promise<string | undefined> {
    if (!files.has(LEVEL_PATH)) {
      // Nothing is left to send, so the group is no longer held waiting for it.
      await this.saveState({ ...state, hasUnsentChanges: false })
      throw new WorldMissingError()
    }
    const cache = (await this.loadCache()).fork()
    const { storage, listener, playerName } = this.deps
    const message = `${title} por ${playerName}`
    const sectorMaps = await this.loadSectorMaps()
    const commit = await pushFiles({ storage, files, cache, sectorMaps, baseCommit: state.baseCommit, message, authorName: playerName, listener, signal, remote })
    cache.retainWhere((path) => files.has(path))
    await this.saveMemory(cache)
    return commit
  }

  private async layout(): Promise<WorldLayout> {
    return { serverDir: this.deps.serverDir, worldDir: await this.deps.resolveWorldDir() }
  }

  private async loadCache(): Promise<HashCache> {
    this.cache ??= await HashCache.load(this.paths.hashCache)
    return this.cache
  }

  private async loadSectorMaps(): Promise<SectorMaps> {
    this.sectorMaps ??= await SectorMaps.load(this.paths.sectorMaps)
    return this.sectorMaps
  }

  private async pullInto(cache: HashCache, signal: AbortSignal, isInScope?: PathScope): Promise<string | undefined> {
    const { storage, listener } = this.deps
    return pullFiles({ storage, layout: await this.layout(), cache, sectorMaps: await this.loadSectorMaps(), listener, signal, isInScope })
  }

  /** Only once the version is really in sync. */
  private async saveMemory(cache: HashCache): Promise<void> {
    await cache.save(this.paths.hashCache)
    this.cache = cache
    // Without it the next upload is only larger.
    await (await this.loadSectorMaps())
      .save(this.paths.sectorMaps, [...cache.syncedShas().values()].map(({ sha }) => sha))
      .catch((error: unknown) => console.warn('Mapa das regiões não gravado', error))
  }

  private readState(): Promise<SyncState> {
    return loadSyncState(this.paths.syncState)
  }

  private saveState(state: SyncState): Promise<void> {
    return saveSyncState(this.paths.syncState, state)
  }
}
