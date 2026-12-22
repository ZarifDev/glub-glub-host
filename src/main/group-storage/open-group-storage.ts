import type { StoredRepo } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { GitHubAccess } from '../github/github-access'
import { GitHubStorage } from '../github/github-storage'
import type { GroupAccess } from './group-access'
import type { GroupStorage } from './group-storage'

export type StorageCredentials = GitHubCredentials

export const openGroupStorage = (repo: StoredRepo, credentials: StorageCredentials): GroupStorage => new GitHubStorage(repo, credentials)

export const openGroupAccess = (repo: StoredRepo, credentials: StorageCredentials): GroupAccess => new GitHubAccess(repo, credentials)
