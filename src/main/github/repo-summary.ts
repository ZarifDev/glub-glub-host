import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, hasStatus } from './client'
import { HttpStatus } from './http-status'

export interface RepoSummary extends WorldRepo {
  isPrivate: boolean
  isAdmin: boolean
  canPush: boolean
  isOrganization: boolean
}

export interface RepoResponse {
  name: string
  private: boolean
  owner: { login: string; type?: string }
  permissions?: { admin?: boolean; push?: boolean }
}

export function toRepoSummary(repo: RepoResponse): RepoSummary {
  return {
    owner: repo.owner.login,
    name: repo.name,
    isPrivate: repo.private,
    isAdmin: repo.permissions?.admin === true,
    canPush: repo.permissions?.push === true,
    isOrganization: repo.owner.type === 'Organization'
  }
}

/** Undefined when the account cannot see the repository: GitHub answers 404 for private repos without access. */
export async function fetchRepoSummary(client: GitHubClient): Promise<RepoSummary | undefined> {
  try {
    return toRepoSummary(await client.requestJson<RepoResponse>('GET', ''))
  } catch (error) {
    if (hasStatus(error, HttpStatus.forbidden, HttpStatus.notFound)) return undefined
    throw error
  }
}
