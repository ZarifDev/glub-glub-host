import type { StoredRepo } from '../../shared/contract'
import { openGroupAccess, openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { readPlayerProfile, type PlayerProfile } from './player-profiles'

/** What every member's app has shared with the group. */
export async function readMemberProfiles(repo: StoredRepo, credentials: StorageCredentials): Promise<PlayerProfile[]> {
  const storage = openGroupStorage(repo, credentials)
  const members = await openGroupAccess(repo, credentials).listMembers()
  const profiles = await Promise.all(members.map(({ login }) => readPlayerProfile(storage, login)))
  return profiles.flatMap((profile) => profile ?? [])
}
