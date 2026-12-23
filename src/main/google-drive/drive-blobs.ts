import { gitBlobSha } from '../github/git-blob-sha'
import type { BulkFile, FileChange, PatchHistory, StoredBlob, UploadFilesRequest } from '../group-storage/group-storage'
import { RecentValues } from '../storage/recent-values'
import { runConcurrently } from '../storage/run-concurrently'
import { splitIntoBatches } from '../storage/split-batches'
import { BLOB_NAME } from './drive-cleanup'
import { driveDownloadUrl, uploadDriveFile } from './drive-files'
import { applyDrivePatches, encodeDrivePatch, readDrivePatch } from './drive-patches'
import type { GoogleClient } from './google-client'

// Settings and player profiles are read again and again; world files are not worth the memory.
const MAX_CACHED_FILE_BYTES = 256 * 1024
const MAX_CACHED_FILES = 32
// Each request to Drive takes about a second, whatever its size, so small files travel together.
const MAX_BUNDLED_FILE_BYTES = 256 * 1024
const MAX_BUNDLE_BYTES = 4 * 1024 * 1024
// Each asked for once, however many of its files are wanted.
const MAX_CACHED_BUNDLES = 4
const DAMAGED_FILE_MESSAGE = 'Arquivo do mundo estragado no Drive'

type StoreOptions = Partial<Pick<UploadFilesRequest, 'signal' | 'onRateLimitWait'>>

/** The contents of a group's files in its folder: whole, as a piece of a bundle, or as patches over an older version. */
export class DriveBlobs {
  private readonly smallFiles = new RecentValues<Buffer>(MAX_CACHED_FILES)
  private readonly bundles = new RecentValues<Promise<Buffer>>(MAX_CACHED_BUNDLES)

  constructor(
    private readonly client: GoogleClient,
    private readonly folderId: string
  ) {}

  /** Checked against its sha, whatever way it is kept. */
  async download({ sha, fileId, part, patches = [] }: StoredBlob, signal?: AbortSignal): Promise<Buffer> {
    if (!fileId) throw new Error(DAMAGED_FILE_MESSAGE)
    const kept = part ? await this.readPart(fileId, part) : await this.client.requestBytes(driveDownloadUrl(fileId), { signal })
    const content = await applyDrivePatches(this.client, kept, patches, signal)
    if (gitBlobSha(content) === sha) return content
    // Asked again next time, in case only this answer was bad.
    this.bundles.forget(fileId)
    throw new Error(DAMAGED_FILE_MESSAGE)
  }

  /** For what is asked for again and again. */
  async read(blob: StoredBlob, signal?: AbortSignal): Promise<Buffer> {
    const known = this.smallFiles.get(blob.sha)
    if (known) return known
    const content = await this.download(blob, signal)
    if (content.length <= MAX_CACHED_FILE_BYTES) this.smallFiles.remember(blob.sha, content)
    return content
  }

  async store(content: Buffer, options: StoreOptions = {}): Promise<StoredBlob> {
    return { sha: gitBlobSha(content), size: content.length, fileId: await this.upload(content, options) }
  }

  async storeAll({ files, signal, onRateLimitWait, onStored }: UploadFilesRequest): Promise<FileChange[]> {
    const isSmall = ({ size }: BulkFile): boolean => size <= MAX_BUNDLED_FILE_BYTES
    const bundles = splitIntoBatches(files.filter(isSmall), { maxBytes: MAX_BUNDLE_BYTES })
    const groups = [...files.filter((file) => !isSmall(file)).map((file) => [file]), ...bundles]
    const changes: FileChange[] = []
    await runConcurrently(
      groups,
      async (group, taskSignal) => {
        const options = { signal: taskSignal, onRateLimitWait }
        const blobs = group.length === 1 ? [await this.storeOne(group[0], options)] : await this.storeBundle(group, options)
        group.forEach(({ path }, index) => changes.push({ path, blob: blobs[index] }))
        group.forEach(onStored)
      },
      signal
    )
    return changes
  }

  readonly patchHistory: PatchHistory = ({ patches = [] }) =>
    [...patches].reverse().map((patch) => ({ from: patch.from, size: patch.size, read: (signal) => readDrivePatch(this.client, patch, signal) }))

  private upload(content: Buffer, options: StoreOptions): Promise<string> {
    return uploadDriveFile(this.client, { name: BLOB_NAME, parents: [this.folderId] }, content, options)
  }

  private async storeOne(file: BulkFile, options: StoreOptions): Promise<StoredBlob> {
    const content = await file.read()
    const patch = await encodeDrivePatch(file, content)
    if (!patch) return this.store(content, options)
    const { sha: from, fileId, part, patches = [] } = file.base!.blob
    return { sha: gitBlobSha(content), size: content.length, fileId, part, patches: [...patches, { from, fileId: await this.upload(patch, options), size: patch.length }] }
  }

  private async storeBundle(files: BulkFile[], options: StoreOptions): Promise<StoredBlob[]> {
    const contents = await Promise.all(files.map((file) => file.read()))
    const fileId = await this.upload(Buffer.concat(contents), options)
    let end = 0
    return contents.map((content) => {
      const offset = end
      end += content.length
      return { sha: gitBlobSha(content), size: content.length, fileId, part: { offset, length: content.length } }
    })
  }

  /** Copied out of the bundle, which would otherwise stay in memory for as long as the piece does. */
  private async readPart(fileId: string, { offset, length }: { offset: number; length: number }): Promise<Buffer> {
    const reading = this.bundles.get(fileId) ?? this.startReadingBundle(fileId)
    return Buffer.from((await reading).subarray(offset, offset + length))
  }

  /** Shared by whoever wants a piece of it, so no one's cancelling stops it. */
  private startReadingBundle(fileId: string): Promise<Buffer> {
    const reading = this.client.requestBytes(driveDownloadUrl(fileId), {})
    this.bundles.remember(fileId, reading)
    reading.catch(() => this.bundles.forget(fileId))
    return reading
  }
}
