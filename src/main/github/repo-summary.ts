import { GitHubClient, GitHubError } from './github-client'

const HTTP_FORBIDDEN = 403
const HTTP_NOT_FOUND = 404

export interface RepoSummary {
  owner: string
  name: string
  isPrivate: boolean
  isAdmin: boolean
  canPush: boolean
}

export interface RepoResponse {
  name: string
  private: boolean
  owner: { login: string }
  permissions?: { admin?: boolean; push?: boolean }
}

export function toRepoSummary(repo: RepoResponse): RepoSummary {
  return {
    owner: repo.owner.login,
    name: repo.name,
    isPrivate: repo.private,
    isAdmin: repo.permissions?.admin === true,
    canPush: repo.permissions?.push === true
  }
}

/** Undefined when the account cannot see the repository: GitHub answers 404 for private repos without access. */
export async function fetchRepoSummary(client: GitHubClient): Promise<RepoSummary | undefined> {
  try {
    return toRepoSummary(await client.requestJson<RepoResponse>('GET', ''))
  } catch (error) {
    if (error instanceof GitHubError && [HTTP_FORBIDDEN, HTTP_NOT_FOUND].includes(error.status)) return undefined
    throw error
  }
}
