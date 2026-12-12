import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import { listMembers } from './collaborators'
import { readPlayerProfile, type PlayerProfile } from './player-profiles'

/** What every member's app has shared with the group. */
export async function readMemberProfiles(repo: WorldRepo, credentials: GitHubCredentials): Promise<PlayerProfile[]> {
  const client = GitHubClient.forRepo(repo, credentials)
  const members = await listMembers(repo, credentials)
  const profiles = await Promise.all(members.map(({ login }) => readPlayerProfile(client, login)))
  return profiles.flatMap((profile) => profile ?? [])
}
