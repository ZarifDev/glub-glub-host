import { gitBlobSha } from '../github/git-blob-sha'
import {
  BranchMovedError,
  publishInSteps,
  type AssetStore,
  type CommitRequest,
  type FileChange,
  type FileLocation,
  type FileWrite,
  type GroupStorage,
  type PatchHistory,
  type PublishRequest,
  type Snapshot,
  type SnapshotAuthor,
  type StoredBlob,
  type StoredFile,
  type UploadFilesRequest
} from '../group-storage/group-storage'
import { BACKUP_BRANCH_PREFIX } from '../group/backup-branches'
import { LOCK_BRANCH, PLAYERS_BRANCH, WORLD_BRANCH } from '../group/repo-layout'
import { runConcurrently } from '../storage/run-concurrently'
import { RecentValues } from '../storage/recent-values'
import { DocRegister, DriveConflictError, type RegisterState } from './doc-register'
import type { DriveCredentials } from './drive-credentials'
import { BLOB_NAME, findUnusedFiles, isDisposable, RETIRED_NAME, SNAPSHOT_NAME } from './drive-cleanup'
import { copyDriveFile, createDriveItem, driveDownloadUrl, inFolder, listDriveFiles, nameContains, named, ownedBy, updateDriveItem, uploadDriveFile } from './drive-files'
import { DriveBlobs } from './drive-blobs'
import { decodeSnapshot, encodeSnapshot, fileIdsOf, type DriveSnapshot } from './drive-snapshot'
import { GoogleClient, isAmbiguousGoogleFailure } from './google-client'
import { readFolder, REGISTER_BRANCHES, registerIdOf } from './group-folder'

const WRITE_ATTEMPTS = 4
const MAX_CACHED_SNAPSHOTS = 4
const ASSET_PREFIX = 'mod-'
const GROUP_GONE_MESSAGE = 'Servidor não encontrado no Google Drive'
const UNREADABLE_REGISTER_MESSAGE = 'Registro do servidor ilegível'
const UNKNOWN_BRANCH_MESSAGE = 'Cópia não encontrada'

interface HeadValue {
  commit: string
}

/** The lock lives inside its own register, so taking it is a single conditional write. */
interface LockValue {
  sha: string
  content: string
}

/**
 * A group in a shared folder, laid out like a small repository: files and versions are written once under an id of
 * their own, and a branch is a register that says which version is current. Until the register is swapped, in one
 * conditional write, a new version is invisible to everyone, so a cut upload never leaves a mixed world.
 */
export class DriveStorage implements GroupStorage {
  private readonly client: GoogleClient
  private readonly snapshots = new RecentValues<DriveSnapshot>(MAX_CACHED_SNAPSHOTS)
  private readonly blobs: DriveBlobs
  private registers?: Promise<Map<string, DocRegister>>

  constructor(
    private readonly folderId: string,
    private readonly credentials: DriveCredentials
  ) {
    this.client = new GoogleClient(credentials)
    this.blobs = new DriveBlobs(this.client, folderId)
  }

  serverNow(): Date {
    return this.client.serverNow()
  }

  async readFile({ path, branch }: FileLocation, signal?: AbortSignal): Promise<StoredFile | undefined> {
    if (branch === LOCK_BRANCH) return this.lockIn(await (await this.registerOf(branch)).read(signal))
    const commit = await this.readHead(branch, signal)
    const blob = commit && (await this.loadSnapshot(commit, signal)).blobs.get(path)
    return blob ? { sha: blob.sha, content: await this.blobs.read(blob, signal) } : undefined
  }

  async writeFile(file: FileWrite): Promise<{ sha: string; commitSha: string }> {
    if (file.branch === LOCK_BRANCH) {
      const { content } = file
      const sha = gitBlobSha(content)
      await this.replaceLock(file.sha, { sha, content: content.toString('base64') })
      return { sha, commitSha: sha }
    }
    const blob = await this.blobs.store(file.content)
    const commitSha = await this.changeFile(file, blob)
    return { sha: blob.sha, commitSha }
  }

  async deleteFile(file: FileLocation & { sha: string; message: string }): Promise<void> {
    if (file.branch === LOCK_BRANCH) return this.replaceLock(file.sha, undefined)
    await this.changeFile(file, null)
  }

  isWriteConflict(error: unknown): boolean {
    return error instanceof DriveConflictError
  }

  isAmbiguousFailure(error: unknown): boolean {
    return isAmbiguousGoogleFailure(error)
  }

  async readHead(branch: string, signal?: AbortSignal): Promise<string | undefined> {
    // Its register holds the lock itself, never a version.
    if (branch === LOCK_BRANCH) return undefined
    if (isRegisterBranch(branch)) return this.headIn(await (await this.registerOf(branch)).read(signal))
    return (await this.findCopies(named(branch), signal))[0]?.properties?.commit
  }

  async readSnapshot(commit: string, signal: AbortSignal): Promise<Snapshot> {
    // Copied: the caller may change its map, and this one answers for the version from now on.
    return { blobs: new Map((await this.loadSnapshot(commit, signal)).blobs) }
  }

  async readAuthor(commit: string, signal: AbortSignal): Promise<SnapshotAuthor> {
    return (await this.loadSnapshot(commit, signal)).author
  }

  async createBranch(branch: string, commit: string, signal: AbortSignal): Promise<void> {
    if (isRegisterBranch(branch)) return this.moveHead(branch, undefined, commit, signal)
    await createDriveItem(this.client, { name: branch, parents: [this.folderId], properties: { commit } }, signal)
  }

  /** Only its owner may delete a file in Drive, so it loses the name here and its owner's app clears it later. */
  async deleteBranch(branch: string, signal: AbortSignal): Promise<void> {
    const copies = await this.findCopies(named(branch), signal)
    if (copies.length === 0) throw new Error(UNKNOWN_BRANCH_MESSAGE)
    for (const { id } of copies) await updateDriveItem(this.client, id, { name: RETIRED_NAME }, signal)
  }

  async listBranches(prefix: string, signal: AbortSignal): Promise<string[]> {
    const copies = await this.findCopies(nameContains(prefix), signal)
    return [...new Set(copies.map(({ name }) => name))].filter((name) => name.startsWith(prefix)).sort()
  }

  downloadBlob(blob: StoredBlob, signal?: AbortSignal): Promise<Buffer> {
    return this.blobs.download(blob, signal)
  }

  async readPatchHistory(): Promise<PatchHistory> {
    return this.blobs.patchHistory
  }

  uploadFiles(request: UploadFilesRequest): Promise<FileChange[]> {
    return this.blobs.storeAll(request)
  }

  async commit({ branch, baseCommit, changes, message, signal }: CommitRequest): Promise<string> {
    const commit = await this.storeSnapshot(baseCommit, changes, message, signal)
    await this.moveHead(branch, baseCommit, commit, signal)
    if (branch === WORLD_BRANCH) {
      this.dropUnusedFiles().catch((error: unknown) => console.warn('Sobras do Drive não apagadas', error))
    }
    return commit
  }

  publish(request: PublishRequest): Promise<string> {
    return publishInSteps(this, request)
  }

  async openAssetStore(signal?: AbortSignal): Promise<AssetStore> {
    const assets = await listDriveFiles(this.client, `${inFolder(this.folderId)} and ${nameContains(ASSET_PREFIX)}`, 'id,name', signal)
    const stored = new Map(assets.map(({ id, name }) => [name, driveDownloadUrl(id)]))
    // Of this person's other servers. Named by content, so Drive can copy it by itself, with nothing going up.
    let elsewhere: Promise<Map<string, string>> | undefined
    const findElsewhere = () =>
      (elsewhere ??= listDriveFiles(this.client, `${nameContains(ASSET_PREFIX)} and ${ownedBy('me')} and trashed = false`, 'id,name', signal).then((files) => new Map(files.map(({ id, name }) => [name, id]))))
    return {
      put: async (name, content) => {
        signal?.throwIfAborted()
        const assetName = ASSET_PREFIX + name
        const existing = stored.get(assetName)
        if (existing) return existing
        const file = { name: assetName, parents: [this.folderId] }
        const twin = (await findElsewhere()).get(assetName)
        const copied = twin && (await copyDriveFile(this.client, twin, file, signal).catch((error: unknown) => void console.warn('Mod não copiado no Drive, enviando', error)))
        const id = copied ?? (await uploadDriveFile(this.client, file, await content(), { signal }))
        stored.set(assetName, driveDownloadUrl(id))
        return driveDownloadUrl(id)
      }
    }
  }

  /**
   * Every upload leaves the replaced files behind, which would fill the account. They go to the Drive trash, where
   * they can still be brought back for 30 days.
   */
  async dropUnusedFiles(): Promise<void> {
    const readHeads = () => Promise.all([this.readHead(WORLD_BRANCH), this.readHead(PLAYERS_BRANCH)])
    const heads = await readHeads()
    const copies = await this.findCopies(nameContains(BACKUP_BRANCH_PREFIX))
    const kept = new Set<string>()
    const keep = async (commit: string | undefined): Promise<void> => {
      if (commit === undefined) return
      kept.add(commit)
      for (const blob of (await this.loadSnapshot(commit)).blobs.values()) for (const id of fileIdsOf(blob)) kept.add(id)
    }
    for (const head of heads) {
      await keep(head)
      await keep(head && (await this.loadSnapshot(head)).parent)
    }
    for (const copy of copies) await keep(copy.properties?.commit)
    const files = await listDriveFiles(this.client, `${inFolder(this.folderId)} and ${ownedBy('me')}`, 'id,name,createdTime')
    // Someone sent a world meanwhile: what is in use has to be read again, which the next upload does.
    if (String(await readHeads()) !== String(heads)) return
    for (const { id } of findUnusedFiles(files, kept, this.serverNow())) await updateDriveItem(this.client, id, { trashed: true })
  }

  async dropLeftFiles(signal: AbortSignal): Promise<void> {
    const kept = new Set<string>()
    for (const branch of [WORLD_BRANCH, PLAYERS_BRANCH]) {
      const head = await this.readHead(branch, signal)
      if (!head) continue
      kept.add(head)
      for (const blob of (await this.loadSnapshot(head, signal)).blobs.values()) for (const id of fileIdsOf(blob)) kept.add(id)
    }
    const files = await listDriveFiles(this.client, `${inFolder(this.folderId)} and ${ownedBy('me')} and trashed = false`, 'id,name', signal)
    const left = files.filter(({ id, name }) => !kept.has(id) && (isDisposable(name) || name.startsWith(ASSET_PREFIX)))
    for (const { id } of left) await updateDriveItem(this.client, id, { trashed: true }, signal)
  }

  /**
   * Whoever leaves the group still owns what they sent and could erase it, so the owner's app makes its own copy of
   * whatever is in use. The copy is made inside Google, without passing through this PC.
   */
  async adoptFilesOf(login: string, signal: AbortSignal): Promise<void> {
    const theirs = new Set((await listDriveFiles(this.client, `${inFolder(this.folderId)} and ${ownedBy(login)}`, 'id', signal)).map(({ id }) => id))
    if (theirs.size === 0) return
    const copies = new Map<string, Promise<string>>()
    for (const branch of [WORLD_BRANCH, PLAYERS_BRANCH]) {
      const head = await this.readHead(branch, signal)
      if (!head) continue
      const own = await this.adoptVersion(head, theirs, copies, signal)
      if (own !== head) await this.moveHead(branch, head, own, signal)
    }
    for (const { id, name, properties } of await this.findCopies(nameContains(BACKUP_BRANCH_PREFIX), signal)) {
      if (!properties?.commit) continue
      const own = await this.adoptVersion(properties.commit, theirs, copies, signal)
      if (own === properties.commit && !theirs.has(id)) continue
      await this.createBranch(name, own, signal)
      await updateDriveItem(this.client, id, { name: RETIRED_NAME }, signal)
    }
  }

  /** The same version when nothing in it belongs to whoever is leaving. */
  private async adoptVersion(commit: string, theirs: Set<string>, copies: Map<string, Promise<string>>, signal: AbortSignal): Promise<string> {
    const { author, message, blobs: current } = await this.loadSnapshot(commit, signal)
    const blobs = new Map(current)
    const leaving = [...blobs].filter(([, blob]) => fileIdsOf(blob).some((id) => theirs.has(id)))
    if (leaving.length === 0 && !theirs.has(commit)) return commit
    await runConcurrently(
      leaving,
      async ([path, blob], taskSignal) => {
        const adopt = (id: string): Promise<string> => {
          if (!theirs.has(id)) return Promise.resolve(id)
          const copying = copies.get(id) ?? copyDriveFile(this.client, id, { name: BLOB_NAME, parents: [this.folderId] }, taskSignal)
          copies.set(id, copying)
          return copying
        }
        const patches = blob.patches && (await Promise.all(blob.patches.map(async (patch) => ({ ...patch, fileId: await adopt(patch.fileId) }))))
        blobs.set(path, { ...blob, fileId: await adopt(blob.fileId!), patches })
      },
      signal
    )
    return this.uploadSnapshot({ author, message, blobs }, signal)
  }

  private findCopies(query: string, signal?: AbortSignal) {
    return listDriveFiles(this.client, `${inFolder(this.folderId)} and ${query}`, 'id,name,properties', signal)
  }

  private async registerOf(branch: string): Promise<DocRegister> {
    this.registers ??= this.openRegisters().catch((error: unknown) => {
      this.registers = undefined
      throw error
    })
    return (await this.registers).get(branch)!
  }

  private async openRegisters(): Promise<Map<string, DocRegister>> {
    const folder = await readFolder(this.client, this.folderId)
    if (!folder) throw new Error(GROUP_GONE_MESSAGE)
    return new Map(REGISTER_BRANCHES.map((branch) => [branch, new DocRegister(this.client, registerIdOf(folder, branch))]))
  }

  private headIn({ text }: RegisterState): string | undefined {
    if (text === '') return undefined
    let commit: unknown
    try {
      commit = (JSON.parse(text) as HeadValue).commit
    } catch (error) {
      throw new Error(UNREADABLE_REGISTER_MESSAGE, { cause: error })
    }
    // Never read as an empty group: the next upload would start a world from nothing over the real one.
    if (typeof commit !== 'string') throw new Error(UNREADABLE_REGISTER_MESSAGE)
    return commit
  }

  /** Damaged text still answers with a sha, so the lock can be taken over it instead of staying stuck. */
  private lockIn({ text }: RegisterState): StoredFile | undefined {
    if (text === '') return undefined
    try {
      const { sha, content } = JSON.parse(text) as LockValue
      if (typeof sha === 'string' && typeof content === 'string') return { sha, content: Buffer.from(content, 'base64') }
    } catch (error) {
      console.warn('Trava do Drive ilegível', error)
    }
    return { sha: gitBlobSha(Buffer.from(text)), content: Buffer.from(text) }
  }

  private async replaceLock(expectedSha: string | undefined, next: LockValue | undefined): Promise<void> {
    const register = await this.registerOf(LOCK_BRANCH)
    for (let attempt = 1; ; attempt++) {
      const state = await register.read()
      if (this.lockIn(state)?.sha !== expectedSha) throw new DriveConflictError()
      try {
        return await register.replace(state, next ? JSON.stringify(next) : '')
      } catch (error) {
        // The document may get a new revision with the same text, which is not someone taking the lock.
        if (!(error instanceof DriveConflictError) || attempt === WRITE_ATTEMPTS) throw error
      }
    }
  }

  /** An unanswered write is settled by reading: a version has an id of its own, so finding it there means it landed. */
  private async moveHead(branch: string, baseCommit: string | undefined, commit: string, signal?: AbortSignal): Promise<void> {
    const register = await this.registerOf(branch)
    for (let attempt = 1; ; attempt++) {
      const state = await register.read(signal)
      const head = this.headIn(state)
      if (head === commit) return
      if (head !== baseCommit) throw new BranchMovedError()
      try {
        return await register.replace(state, JSON.stringify({ commit } satisfies HeadValue), signal)
      } catch (error) {
        signal?.throwIfAborted()
        const canSettle = error instanceof DriveConflictError || isAmbiguousGoogleFailure(error)
        if (!canSettle || attempt === WRITE_ATTEMPTS) throw error
      }
    }
  }

  /** Two members may change different files of the same branch at once, so only a change to this file is a conflict. */
  private async changeFile({ path, branch, sha, message }: FileLocation & { sha?: string; message: string }, blob: StoredBlob | null): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const head = await this.readHead(branch)
      const current = head ? (await this.loadSnapshot(head)).blobs.get(path)?.sha : undefined
      if (current !== sha) throw new DriveConflictError()
      const commit = await this.storeSnapshot(head, [{ path, blob }], message)
      try {
        await this.moveHead(branch, head, commit)
        return commit
      } catch (error) {
        if (!(error instanceof BranchMovedError) || attempt === WRITE_ATTEMPTS) throw error
      }
    }
  }

  private async storeSnapshot(parent: string | undefined, changes: FileChange[], message: string, signal?: AbortSignal): Promise<string> {
    const blobs = new Map(parent ? (await this.loadSnapshot(parent, signal)).blobs : [])
    for (const { path, blob } of changes) blob ? blobs.set(path, blob) : blobs.delete(path)
    const author = { name: this.credentials.login, date: this.serverNow().toISOString() }
    return this.uploadSnapshot({ author, message, parent, blobs }, signal)
  }

  private async uploadSnapshot(snapshot: DriveSnapshot, signal?: AbortSignal): Promise<string> {
    const commit = await uploadDriveFile(this.client, { name: SNAPSHOT_NAME, parents: [this.folderId] }, encodeSnapshot(snapshot), { signal })
    this.snapshots.remember(commit, snapshot)
    return commit
  }

  private async loadSnapshot(commit: string, signal?: AbortSignal): Promise<DriveSnapshot> {
    const known = this.snapshots.get(commit)
    if (known) return known
    const snapshot = decodeSnapshot(await this.client.requestBytes(driveDownloadUrl(commit), { signal }))
    this.snapshots.remember(commit, snapshot)
    return snapshot
  }
}

const isRegisterBranch = (branch: string): boolean => REGISTER_BRANCHES.some((known) => known === branch)
