import type { WorldRepo } from '../../shared/contract'
import {
  assertHead,
  type AssetStore,
  type CommitRequest,
  type FileChange,
  type FileLocation,
  type FileWrite,
  type GroupStorage,
  type Snapshot,
  type SnapshotAuthor,
  type SnapshotFiles,
  type StoredBlob,
  type StoredFile,
  type UploadFilesRequest
} from '../group-storage/group-storage'
import { LOCK_BRANCH } from '../group/repo-layout'
import { GitHubClient, isAmbiguousFailure, type GitHubCredentials } from './client'
import {
  createBranch,
  createOrphanCommit,
  createTree,
  deleteBranch,
  downloadBlob,
  listBranches,
  moveBranch,
  readBranchHead,
  readCommitAuthor,
  readCommitTree
} from './git-data'
import { openReleaseStore } from './release-assets'
import { deleteRepoFile, isWriteConflict, readRepoFile, writeRepoFile } from './repo-file'
import { downloadSnapshot } from './snapshot-download'
import { uploadBlobs } from './upload-blobs'

const MODS_RELEASE_TAG = 'mods'

/** One private repository per group. */
export class GitHubStorage implements GroupStorage {
  private readonly client: GitHubClient
  private readTree?: { commit: string; treeSha: string }

  constructor(
    private readonly repo: WorldRepo,
    private readonly credentials: GitHubCredentials
  ) {
    this.client = GitHubClient.forRepo(repo, credentials)
  }

  serverNow(): Date {
    return this.client.serverNow()
  }

  readFile(location: FileLocation, signal?: AbortSignal): Promise<StoredFile | undefined> {
    return readRepoFile(this.client, location, signal)
  }

  writeFile(file: FileWrite): Promise<{ sha: string; commitSha: string }> {
    return writeRepoFile(this.client, file)
  }

  deleteFile(file: FileLocation & { sha: string; message: string }): Promise<void> {
    return deleteRepoFile(this.client, file)
  }

  isWriteConflict(error: unknown): boolean {
    return isWriteConflict(error)
  }

  isAmbiguousFailure(error: unknown): boolean {
    return isAmbiguousFailure(error)
  }

  readHead(branch: string, signal: AbortSignal): Promise<string | undefined> {
    return readBranchHead(this.client, branch, signal)
  }

  async readSnapshot(commit: string, signal: AbortSignal): Promise<Snapshot> {
    const { treeSha, blobs } = await readCommitTree(this.client, commit, signal)
    this.readTree = { commit, treeSha }
    return { blobs }
  }

  readAuthor(commit: string, signal: AbortSignal): Promise<SnapshotAuthor> {
    return readCommitAuthor(this.client, commit, signal)
  }

  createBranch(branch: string, commit: string, signal: AbortSignal): Promise<void> {
    return createBranch(this.client, branch, commit, signal)
  }

  deleteBranch(branch: string, signal: AbortSignal): Promise<void> {
    return deleteBranch(this.client, branch, signal)
  }

  listBranches(prefix: string, signal: AbortSignal): Promise<string[]> {
    return listBranches(this.client, prefix, signal)
  }

  downloadBlob(blob: StoredBlob, signal: AbortSignal): Promise<Buffer> {
    return downloadBlob(this.client, blob.sha, signal)
  }

  downloadSnapshot(commit: string, signal: AbortSignal): Promise<SnapshotFiles> {
    return downloadSnapshot(this.client, commit, signal)
  }

  /** The batches need some commit to start from; a group without a world yet still has its lock branch. */
  async uploadFiles(request: UploadFilesRequest): Promise<FileChange[]> {
    const anchorCommit = request.baseCommit ?? (await this.readHead(LOCK_BRANCH, request.signal))
    return uploadBlobs(this.client, request, anchorCommit)
  }

  async commit({ branch, baseCommit, changes, message, signal }: CommitRequest): Promise<string> {
    const treeChanges = changes.map(({ path, blob }) => ({ path, sha: blob?.sha ?? null }))
    const treeSha = await createTree(this.client, treeChanges, await this.treeOf(baseCommit, signal), signal)
    const commit = await createOrphanCommit(this.client, treeSha, message, signal)
    await assertHead(this, branch, baseCommit, signal)
    if (baseCommit === undefined) await createBranch(this.client, branch, commit, signal)
    else await moveBranch(this.client, branch, commit, signal)
    return commit
  }

  openAssetStore(signal?: AbortSignal): Promise<AssetStore> {
    return openReleaseStore(this.repo, this.credentials, MODS_RELEASE_TAG, signal)
  }

  private async treeOf(commit: string | undefined, signal: AbortSignal): Promise<string | undefined> {
    if (commit === undefined) return undefined
    return this.readTree?.commit === commit ? this.readTree.treeSha : (await readCommitTree(this.client, commit, signal)).treeSha
  }
}
