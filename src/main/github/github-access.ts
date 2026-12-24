import type { WorldRepo } from '../../shared/contract'
import type { GroupAccess, GroupSummary, MemberSummary } from '../group-storage/group-access'
import { addMember, claimAccess, listInvited, listMembers, removeMember } from '../group/collaborators'
import { GitHubClient, hasStatus, type GitHubCredentials } from './client'
import { HttpStatus } from './http-status'
import { fetchRepoSummary, type RepoResponse } from './repo-summary'

export class GitHubAccess implements GroupAccess {
  constructor(
    private readonly repo: WorldRepo,
    private readonly credentials: GitHubCredentials
  ) {}

  /** A public repository shows the network password to anyone, so it is never taken for a group. */
  async describe(): Promise<GroupSummary | undefined> {
    const summary = await fetchRepoSummary(GitHubClient.forRepo(this.repo, this.credentials))
    return summary?.isPrivate ? summary : undefined
  }

  claim(): Promise<GroupSummary | undefined> {
    return claimAccess(this.repo, this.credentials)
  }

  async rename(name: string): Promise<WorldRepo> {
    const renamed = await GitHubClient.forRepo(this.repo, this.credentials).requestJson<RepoResponse>('PATCH', '', { body: { name } })
    return { owner: renamed.owner.login, name: renamed.name }
  }

  listMembers(): Promise<MemberSummary[]> {
    return listMembers(this.repo, this.credentials)
  }

  addMember(login: string): Promise<void> {
    return addMember(this.repo, this.credentials, login)
  }

  listInvited(): Promise<string[]> {
    return listInvited(this.repo, this.credentials)
  }

  removeMember(login: string): Promise<void> {
    return removeMember(this.repo, this.credentials, login)
  }

  /** GitHub lets the owner bring it back for a while, in the settings of the account. */
  async deleteGroup(): Promise<boolean> {
    try {
      await GitHubClient.forRepo(this.repo, this.credentials).requestJson('DELETE', '', { isRetryable: true })
      return true
    } catch (error) {
      if (hasStatus(error, HttpStatus.forbidden)) return false
      if (hasStatus(error, HttpStatus.notFound)) return true
      throw error
    }
  }
}
