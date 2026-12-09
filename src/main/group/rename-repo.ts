import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import type { RepoResponse } from '../github/repo-summary'
import { assertNoActiveHost } from '../session/host-lease'

export async function renameRepo(repo: WorldRepo, name: string, credentials: GitHubCredentials): Promise<WorldRepo> {
  const client = GitHubClient.forRepo(repo, credentials)
  await assertNoActiveHost(client)
  const renamed = await client.requestJson<RepoResponse>('PATCH', '', { body: { name } })
  return { owner: renamed.owner.login, name: renamed.name }
}
