import type { StoredRepo } from '../../shared/contract'
import { openGroupAccess, openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readPlayerProfile, type PlayerProfile } from './player-profiles'

export type MemberProfile = PlayerProfile & { login: string }

/** What every member's app has shared with the group. */
export async function readMemberProfiles(repo: StoredRepo, credentials: StorageCredentials): Promise<MemberProfile[]> {
  const storage = openGroupStorage(repo, credentials)
  const members = await openGroupAccess(repo, credentials).listMembers()
  const profiles = await Promise.all(members.map(async ({ login }) => ({ login, profile: await readPlayerProfile(storage, login) })))
  return profiles.flatMap(({ login, profile }) => (profile ? [{ ...profile, login }] : []))
}
