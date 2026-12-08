import { GitHubClient } from './github-client'

const BLOB_MODE = '100644'

export interface RemoteBlob {
  sha: string
  size: number
}

export interface BranchTree {
  treeSha: string
  blobs: Map<string, RemoteBlob>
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

export async function readBranchTree(client: GitHubClient, branch: string): Promise<BranchTree> {
  const tree = await client.requestJson<TreeResponse>('GET', `/git/trees/${branch}?recursive=1`)
  if (tree.truncated) throw new Error('Repositório grande demais para sincronizar')
  const blobs = new Map<string, RemoteBlob>()
  for (const entry of tree.tree) {
    if (entry.type === 'blob') blobs.set(entry.path, { sha: entry.sha, size: entry.size ?? 0 })
  }
  return { treeSha: tree.sha, blobs }
}

export function downloadBlob(client: GitHubClient, sha: string): Promise<Buffer> {
  return client.requestBytes(`/git/blobs/${sha}`)
}

export async function uploadBlob(client: GitHubClient, content: Buffer): Promise<string> {
  const blob = await client.requestJson<{ sha: string }>('POST', '/git/blobs', {
    content: content.toString('base64'),
    encoding: 'base64'
  })
  return blob.sha
}

export async function createTree(client: GitHubClient, changes: TreeChange[], baseTreeSha?: string): Promise<string> {
  const tree = await client.requestJson<{ sha: string }>('POST', '/git/trees', {
    base_tree: baseTreeSha,
    tree: changes.map(({ path, sha }) => ({ path, sha, mode: BLOB_MODE, type: 'blob' }))
  })
  return tree.sha
}

export async function createOrphanCommit(client: GitHubClient, treeSha: string, message: string): Promise<string> {
  const commit = await client.requestJson<{ sha: string }>('POST', '/git/commits', {
    message,
    tree: treeSha,
    parents: []
  })
  return commit.sha
}

export async function forceBranchTo(client: GitHubClient, branch: string, commitSha: string): Promise<void> {
  await client.requestJson('PATCH', `/git/refs/heads/${branch}`, { sha: commitSha, force: true })
}
