import { GitHubClient, GitHubError } from './github-client'

const HTTP_NOT_FOUND = 404
const HTTP_CONFLICT = 409
const HTTP_UNPROCESSABLE = 422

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

export function isWriteConflict(error: unknown): boolean {
  return error instanceof GitHubError && (error.status === HTTP_CONFLICT || error.status === HTTP_UNPROCESSABLE)
}

export async function readRepoFile(client: GitHubClient, { path, branch }: RepoFileLocation): Promise<RepoFile | undefined> {
  try {
    const file = await client.requestJson<{ sha: string; content: string }>('GET', `/contents/${path}?ref=${branch}`)
    return { content: Buffer.from(file.content, 'base64'), sha: file.sha }
  } catch (error) {
    if (error instanceof GitHubError && error.status === HTTP_NOT_FOUND) return undefined
    throw error
  }
}

export async function writeRepoFile(client: GitHubClient, file: RepoFileWrite): Promise<string> {
  const result = await client.requestJson<{ content: { sha: string } }>('PUT', `/contents/${file.path}`, {
    message: file.message,
    branch: file.branch,
    content: file.content.toString('base64'),
    sha: file.sha
  })
  return result.content.sha
}

export async function deleteRepoFile(client: GitHubClient, file: RepoFileLocation & { sha: string; message: string }): Promise<void> {
  await client.requestJson('DELETE', `/contents/${file.path}`, {
    message: file.message,
    branch: file.branch,
    sha: file.sha
  })
}
