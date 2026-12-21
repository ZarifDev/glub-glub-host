import { GitHubClient, hasStatus } from './client'
import { HttpStatus } from './http-status'

// These files are a few kilobytes.
const FILE_TIMEOUT_MS = 20_000

export interface RepoFile {
  content: Buffer
  sha: string
}

export interface RepoFileLocation {
  path: string
  branch: string
}

export interface RepoFileWrite extends RepoFileLocation {
  content: Buffer
  message: string
  sha?: string
}

/** The Contents API rejects a write whose base sha is no longer current. */
export const isWriteConflict = (error: unknown): boolean =>
  hasStatus(error, HttpStatus.conflict, HttpStatus.unprocessable)

export async function readRepoFile(client: GitHubClient, { path, branch }: RepoFileLocation, signal?: AbortSignal): Promise<RepoFile | undefined> {
  try {
    const file = await client.requestJson<{ sha: string; content: string }>('GET', `/contents/${path}?ref=${branch}`, { isConditional: true, timeoutMs: FILE_TIMEOUT_MS, ...(signal && { signal }) })
    return { content: Buffer.from(file.content, 'base64'), sha: file.sha }
  } catch (error) {
    if (hasStatus(error, HttpStatus.notFound)) return undefined
    throw error
  }
}

export async function writeRepoFile(client: GitHubClient, file: RepoFileWrite): Promise<{ sha: string; commitSha: string }> {
  const result = await client.requestJson<{ content: { sha: string }; commit: { sha: string } }>('PUT', `/contents/${file.path}`, {
    timeoutMs: FILE_TIMEOUT_MS,
    body: { message: file.message, branch: file.branch, content: file.content.toString('base64'), sha: file.sha }
  })
  return { sha: result.content.sha, commitSha: result.commit.sha }
}

export async function deleteRepoFile(
  client: GitHubClient,
  file: RepoFileLocation & { sha: string; message: string }
): Promise<void> {
  await client.requestJson('DELETE', `/contents/${file.path}`, {
    timeoutMs: FILE_TIMEOUT_MS,
    body: { message: file.message, branch: file.branch, sha: file.sha }
  })
}
