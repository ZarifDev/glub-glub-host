import type { WorldRepo } from '../../shared/contract'
import { GitHubClient, type GitHubCredentials } from '../github/client'
import type { PlayerNicks } from '../world/carry-player-data'
import { listMembers } from './collaborators'
import { readPlayerProfile } from './player-profiles'

/** The nicks every member has shared with the group. */
export async function readMemberNicks(repo: WorldRepo, credentials: GitHubCredentials): Promise<PlayerNicks[]> {
  const client = GitHubClient.forRepo(repo, credentials)
  const members = await listMembers(repo, credentials)
  const profiles = await Promise.all(members.map(({ login }) => readPlayerProfile(client, login)))
  return profiles.flatMap((profile) => (profile ? [{ nick: profile.nick, previousNicks: profile.previousNicks ?? [] }] : []))
}
