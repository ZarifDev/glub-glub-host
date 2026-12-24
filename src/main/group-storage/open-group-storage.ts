import type { StoredRepo } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { GitHubAccess } from '../github/github-access'
import { GitHubStorage } from '../github/github-storage'
import { createLockBranch, createWorldRepo } from '../github/world-repos'
import { listInvitations } from '../group/collaborators'
import { DriveAccess } from '../google-drive/drive-access'
import type { DriveCredentials } from '../google-drive/drive-credentials'
import { createDriveGroup, listSharedDriveGroups } from '../google-drive/drive-groups'
import { DriveStorage } from '../google-drive/drive-storage'
import type { GroupAccess } from './group-access'
import type { GroupStorage } from './group-storage'

export type StorageCredentials = GitHubCredentials | DriveCredentials

const WRONG_ACCOUNT_MESSAGE = 'Essa conta não é a do servidor'

export const isDriveCredentials = (credentials: StorageCredentials): credentials is DriveCredentials => 'kind' in credentials

const driveStorages = new WeakMap<DriveCredentials, Map<string, DriveStorage>>()

/** Kept while the sign-in lasts: what it already read of a group never changes, so asking again is only slower. */
function driveStorageOf(credentials: DriveCredentials, folderId: string): DriveStorage {
  const storages = driveStorages.get(credentials) ?? new Map<string, DriveStorage>()
  driveStorages.set(credentials, storages)
  const storage = storages.get(folderId) ?? new DriveStorage(folderId, credentials)
  storages.set(folderId, storage)
  return storage
}

/** The two never cross: one service must not receive the other's login, nor look there for a group it does not have. */
function choose<T>(repo: StoredRepo, credentials: StorageCredentials, github: (credentials: GitHubCredentials) => T, drive: (credentials: DriveCredentials, folderId: string) => T): T {
  if (isDriveCredentials(credentials) !== Boolean(repo.driveFolderId)) throw new Error(WRONG_ACCOUNT_MESSAGE)
  return isDriveCredentials(credentials) ? drive(credentials, repo.driveFolderId!) : github(credentials)
}

export const openGroupStorage = (repo: StoredRepo, credentials: StorageCredentials): GroupStorage =>
  choose<GroupStorage>(repo, credentials, (github) => new GitHubStorage(repo, github), driveStorageOf)

export const openGroupAccess = (repo: StoredRepo, credentials: StorageCredentials): GroupAccess =>
  choose<GroupAccess>(repo, credentials, (github) => new GitHubAccess(repo, github), (drive, folderId) => new DriveAccess(repo, folderId, drive))

/** Where this account was let in, joined groups included. */
export const listGroupInvites = (credentials: StorageCredentials): Promise<StoredRepo[]> =>
  isDriveCredentials(credentials) ? listSharedDriveGroups(credentials) : listInvitations(credentials)

export const createGroupRepo = (name: string, login: string, credentials: StorageCredentials): Promise<StoredRepo> =>
  isDriveCredentials(credentials) ? createDriveGroup(name, credentials) : createWorldRepo(name, login, credentials)

/** Drive creates the lock with the folder; GitHub needs a branch with something in it. */
export async function prepareLock(storage: GroupStorage, credentials: StorageCredentials, settingsContent: Buffer, signal: AbortSignal): Promise<void> {
  if (!isDriveCredentials(credentials)) await createLockBranch(storage, settingsContent, signal)
}
