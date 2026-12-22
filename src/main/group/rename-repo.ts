import type { StoredRepo, WorldRepo } from '../../shared/contract'
import { openGroupAccess, openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { assertNoActiveHost } from '../session/host-lease'

export async function renameRepo(repo: StoredRepo, name: string, credentials: StorageCredentials): Promise<WorldRepo> {
  await assertNoActiveHost(openGroupStorage(repo, credentials))
  return openGroupAccess(repo, credentials).rename(name)
}
