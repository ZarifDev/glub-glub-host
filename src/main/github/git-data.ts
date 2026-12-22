import type { SnapshotAuthor, StoredBlob } from '../group-storage/group-storage'
import { GitHubClient, hasStatus, isAmbiguousFailure } from './client'
import { HttpStatus } from './http-status'

const BLOB_MODE = '100644'
const HEADS_REF_PREFIX = 'refs/heads/'
const TOO_LARGE_MESSAGE = 'Repositório grande demais para sincronizar'

export interface CommitTree {
  treeSha: string
  blobs: Map<string, StoredBlob>
}

export interface TreeChange {
  path: string
  sha: string | null
}

interface TreeResponse {
  sha: string
  truncated: boolean
  tree: { path: string; type: string; sha: string; size?: number }[]
}

/** Undefined while the branch does not exist; GitHub answers 409 for a repository without commits. */
export async function readBranchHead(client: GitHubClient, branch: string, signal: AbortSignal): Promise<string | undefined> {
  try {
    const ref = await client.requestJson<{ object: { sha: string } }>('GET', `/git/ref/heads/${branch}`, { signal, isConditional: true })
    return ref.object.sha
  } catch (error) {
    if (hasStatus(error, HttpStatus.notFound, HttpStatus.conflict)) return undefined
    throw error
  }
}

export async function readCommitTree(client: GitHubClient, commitSha: string, signal: AbortSignal): Promise<CommitTree> {
  const tree = await client.requestJson<TreeResponse>('GET', `/git/trees/${commitSha}?recursive=1`, { signal })
  if (tree.truncated) throw new Error(TOO_LARGE_MESSAGE)
  const blobs = new Map<string, StoredBlob>()
  for (const entry of tree.tree) {
    if (entry.type === 'blob') blobs.set(entry.path, { sha: entry.sha, size: entry.size ?? 0 })
  }
  return { treeSha: tree.sha, blobs }
}

interface CommitResponse {
  author: { name: string; date: string }
}

export async function readCommitAuthor(client: GitHubClient, commitSha: string, signal: AbortSignal): Promise<SnapshotAuthor> {
  return (await client.requestJson<CommitResponse>('GET', `/git/commits/${commitSha}`, { signal })).author
}

export function downloadBlob(client: GitHubClient, sha: string, signal: AbortSignal): Promise<Buffer> {
  return client.requestBytes(`/git/blobs/${sha}`, { signal })
}

/** Blobs are content-addressed, so a repeated upload is harmless and the client may retry it. */
export async function uploadBlob(
  client: GitHubClient,
  content: Buffer,
  signal: AbortSignal,
  onRateLimitWait: (waitMs: number) => void
): Promise<string> {
  const blob = await client.requestJson<{ sha: string }>('POST', '/git/blobs', {
    body: { content: content.toString('base64'), encoding: 'base64' },
    signal,
    isRetryable: true,
    onRateLimitWait
  })
  return blob.sha
}

export async function createTree(
  client: GitHubClient,
  changes: TreeChange[],
  baseTreeSha: string | undefined,
  signal: AbortSignal
): Promise<string> {
  const tree = await client.requestJson<{ sha: string }>('POST', '/git/trees', {
    body: { base_tree: baseTreeSha, tree: changes.map(({ path, sha }) => ({ path, sha, mode: BLOB_MODE, type: 'blob' })) },
    signal
  })
  return tree.sha
}

export async function createOrphanCommit(
  client: GitHubClient,
  treeSha: string,
  message: string,
  signal: AbortSignal
): Promise<string> {
  const commit = await client.requestJson<{ sha: string }>('POST', '/git/commits', {
    body: { message, tree: treeSha, parents: [] },
    signal
  })
  return commit.sha
}

export async function createBranch(client: GitHubClient, branch: string, commitSha: string, signal: AbortSignal): Promise<void> {
  await client.requestJson('POST', '/git/refs', { body: { ref: HEADS_REF_PREFIX + branch, sha: commitSha }, signal })
}

/** World commits are parentless, so moving the branch is always a forced update. */
export async function moveBranch(client: GitHubClient, branch: string, commitSha: string, signal: AbortSignal): Promise<void> {
  try {
    await client.requestJson('PATCH', `/git/refs/heads/${branch}`, { body: { sha: commitSha, force: true }, signal })
  } catch (error) {
    if (isAmbiguousFailure(error) && (await readBranchHead(client, branch, signal)) === commitSha) return
    throw error
  }
}

export async function deleteBranch(client: GitHubClient, branch: string, signal: AbortSignal): Promise<void> {
  await client.requestJson('DELETE', `/git/refs/heads/${branch}`, { signal })
}

export async function listBranches(client: GitHubClient, prefix: string, signal: AbortSignal): Promise<string[]> {
  const refs = await client.requestJson<{ ref: string }[]>('GET', `/git/matching-refs/heads/${prefix}`, { signal })
  return refs.map(({ ref }) => ref.slice(HEADS_REF_PREFIX.length))
}
