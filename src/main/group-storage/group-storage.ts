import { setTimeout as delay } from 'node:timers/promises'

const BRANCH_MOVED_MESSAGE = 'O mundo mudou na nuvem'
// A read may answer with the previous head for a moment after a write.
const STALE_HEAD_REREADS = 3
const STALE_HEAD_REREAD_DELAY_MS = 1_000

export interface StoredBlob {
  /** Git blob sha in every storage, so a synced world is recognized wherever it is kept. */
  sha: string
  size: number
  /** Where the storage keeps the bytes, when the sha alone does not find them. */
  fileId?: string
}

/** What a branch holds at one moment; never changes once created. */
export interface Snapshot {
  blobs: Map<string, StoredBlob>
}

export interface SnapshotAuthor {
  name: string
  date: string
}

/** `blob` is null for a file that leaves the branch. */
export interface FileChange {
  path: string
  blob: StoredBlob | null
}

export interface FileLocation {
  path: string
  branch: string
}

export interface StoredFile {
  content: Buffer
  sha: string
}

export interface FileWrite extends FileLocation {
  content: Buffer
  message: string
  /** The sha being replaced; a write over anything else is refused. */
  sha?: string
}

export interface BulkFile {
  path: string
  size: number
  sha: string
  read(): Promise<Buffer>
}

export interface UploadFilesRequest {
  files: BulkFile[]
  baseCommit: string | undefined
  signal: AbortSignal
  onRateLimitWait(waitMs: number): void
  onStored(file: BulkFile): void
}

export interface CommitRequest {
  branch: string
  /** The commit goes on top of this one and only if the branch still points at it. */
  baseCommit: string | undefined
  changes: FileChange[]
  message: string
  signal: AbortSignal
}

export interface SnapshotFiles {
  /** The file's bytes, only when they are exactly the blob asked for; undefined otherwise. */
  read(repoPath: string, blobSha: string): Promise<Buffer | undefined>
  dispose(): Promise<void>
}

export interface AssetStore {
  /** Returns the asset's download address, uploading only when no asset has that name. */
  put(name: string, content: () => Promise<Buffer>): Promise<string>
}

/** Where one group keeps its world, settings, lock and mods. */
export interface GroupStorage {
  /** The service's clock, so lock ages never depend on a skewed local one. */
  serverNow(): Date

  /** Undefined only when the file is known not to exist; not knowing is an error. */
  readFile(location: FileLocation, signal?: AbortSignal): Promise<StoredFile | undefined>
  writeFile(file: FileWrite): Promise<{ sha: string; commitSha: string }>
  deleteFile(file: FileLocation & { sha: string; message: string }): Promise<void>
  /** Someone else wrote first. */
  isWriteConflict(error: unknown): boolean
  /** The request may or may not have been applied. */
  isAmbiguousFailure(error: unknown): boolean

  readHead(branch: string, signal: AbortSignal): Promise<string | undefined>
  readSnapshot(commit: string, signal: AbortSignal): Promise<Snapshot>
  readAuthor(commit: string, signal: AbortSignal): Promise<SnapshotAuthor>
  createBranch(branch: string, commit: string, signal: AbortSignal): Promise<void>
  deleteBranch(branch: string, signal: AbortSignal): Promise<void>
  listBranches(prefix: string, signal: AbortSignal): Promise<string[]>

  downloadBlob(blob: StoredBlob, signal: AbortSignal): Promise<Buffer>
  /** Many files in one request, for the storages that can. */
  downloadSnapshot?(commit: string, signal: AbortSignal): Promise<SnapshotFiles>
  /** Puts the contents in the storage; they belong to no branch until committed. */
  uploadFiles(request: UploadFilesRequest): Promise<FileChange[]>
  /** All the changes at once, or none; throws BranchMovedError when the branch left `baseCommit`. */
  commit(request: CommitRequest): Promise<string>

  openAssetStore(signal?: AbortSignal): Promise<AssetStore>
}

export class BranchMovedError extends Error {
  constructor() {
    super(BRANCH_MOVED_MESSAGE)
  }
}

export async function assertHead(storage: Pick<GroupStorage, 'readHead'>, branch: string, commit: string | undefined, signal: AbortSignal): Promise<void> {
  for (let reread = 0; (await storage.readHead(branch, signal)) !== commit; reread++) {
    if (reread === STALE_HEAD_REREADS) throw new BranchMovedError()
    await delay(STALE_HEAD_REREAD_DELAY_MS, undefined, { signal })
  }
}
