import { randomUUID } from 'node:crypto'
import type { GitHubClient } from './client'
import { createBranch, deleteBranch, listBranches, readCommitTree } from './git-data'

const TEMP_BRANCH_PREFIX = 'upload-'
const BATCH_COMMIT_TITLE = 'Arquivos do mundo'
const MAX_BATCH_BYTES = 8 * 1024 * 1024
const MAX_BATCH_FILES = 100
const MUTATION = `mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`
const STORED_DIFFERENTLY_MESSAGE = 'O GitHub guardou um arquivo diferente do enviado'

export interface BulkFile {
  path: string
  size: number
  sha: string
  read(): Promise<Buffer>
}

export interface BulkUpload {
  client: GitHubClient
  files: BulkFile[]
  /** Any existing commit of the repository: the batches are committed on a branch cut from it. */
  anchorCommit: string
  signal: AbortSignal
  beforeRequest(signal: AbortSignal): Promise<void>
  onRateLimitWait(waitMs: number): void
  onBatchStored(batch: BulkFile[]): void
}

export function splitIntoBatches(files: BulkFile[]): BulkFile[][] {
  const batches: BulkFile[][] = []
  let current: BulkFile[] = []
  let currentBytes = 0
  for (const file of files) {
    const isFull = current.length >= MAX_BATCH_FILES || currentBytes + file.size > MAX_BATCH_BYTES
    if (current.length > 0 && isFull) {
      batches.push(current)
      current = []
      currentBytes = 0
    }
    current.push(file)
    currentBytes += file.size
  }
  if (current.length > 0) batches.push(current)
  return batches
}

async function commitBatch(
  client: GitHubClient,
  branch: string,
  parent: string,
  batch: BulkFile[],
  onRateLimitWait: (waitMs: number) => void
): Promise<string> {
  const additions = await Promise.all(batch.map(async (file) => ({ path: file.path, contents: (await file.read()).toString('base64') })))
  const input = {
    branch: { repositoryNameWithOwner: client.repositoryName, branchName: branch },
    message: { headline: BATCH_COMMIT_TITLE },
    fileChanges: { additions },
    expectedHeadOid: parent
  }
  const data = await client.requestGraphql<{ createCommitOnBranch: { commit: { oid: string } } }>(MUTATION, { input }, { onRateLimitWait })
  return data.createCommitOnBranch.commit.oid
}

/** The commit's tree is read back, so a file stored differently from what the world's tree will name never goes unnoticed. */
async function assertStored(client: GitHubClient, commit: string, batch: BulkFile[], signal: AbortSignal): Promise<void> {
  const { blobs } = await readCommitTree(client, commit, signal)
  if (batch.some((file) => blobs.get(file.path)?.sha !== file.sha)) throw new Error(STORED_DIFFERENTLY_MESSAGE)
}

/** An app that died mid-upload leaves its branch, which would keep those files in the repository for good. Only one uploads at a time. */
async function deleteLeftoverBranches(client: GitHubClient, signal: AbortSignal): Promise<void> {
  try {
    for (const branch of await listBranches(client, TEMP_BRANCH_PREFIX, signal)) await deleteBranch(client, branch, signal)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Ramos temporários antigos não apagados', error)
  }
}

/**
 * Stores many small files with one request per batch instead of one per file, which is what the write limit counts.
 * The batches are committed on a temporary branch only to put the blobs in the repository; the world's tree is built
 * from their shas afterwards and the branch is deleted.
 */
export async function uploadInBatches(upload: BulkUpload): Promise<void> {
  const { client, files, anchorCommit, signal, beforeRequest, onRateLimitWait, onBatchStored } = upload
  const branch = `${TEMP_BRANCH_PREFIX}${randomUUID()}`
  await deleteLeftoverBranches(client, signal)
  await beforeRequest(signal)
  await createBranch(client, branch, anchorCommit, signal)
  try {
    let parent = anchorCommit
    for (const batch of splitIntoBatches(files)) {
      await beforeRequest(signal)
      parent = await commitBatch(client, branch, parent, batch, onRateLimitWait)
      await assertStored(client, parent, batch, signal)
      onBatchStored(batch)
    }
  } finally {
    await deleteBranch(client, branch, new AbortController().signal).catch((error: unknown) => console.warn('Ramo temporário não apagado', branch, error))
  }
}
