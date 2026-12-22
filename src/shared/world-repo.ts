import type { LocalProfile, StoredRepo, WorldRepo } from './contract'

export const repoKey = ({ owner, name }: WorldRepo): string => `${owner}/${name}`.toLowerCase()

export const isSameRepo = (repo: WorldRepo, other: WorldRepo): boolean =>
  repo.owner.toLowerCase() === other.owner.toLowerCase() && repo.name.toLowerCase() === other.name.toLowerCase()

const GITHUB_URL = 'https://github.com'
const DRIVE_FOLDERS_URL = 'https://drive.google.com/drive/folders'

/** The page where a person sees the group's files. */
export const repoUrl = ({ owner, name, driveFolderId }: StoredRepo): string =>
  driveFolderId ? `${DRIVE_FOLDERS_URL}/${driveFolderId}` : `${GITHUB_URL}/${owner}/${name}`

export const isOwnedBy = (repo: WorldRepo, login: string): boolean => repo.owner.toLowerCase() === login.toLowerCase()

export const canManage = (group: WorldRepo & { operators?: string[] }, login: string): boolean =>
  isOwnedBy(group, login) || (group.operators ?? []).includes(login.toLowerCase())

export const findActiveGroup = ({ groups, activeGroup }: Pick<LocalProfile, 'groups' | 'activeGroup'>): LocalProfile['groups'][number] | undefined =>
  activeGroup && groups.find((group) => isSameRepo(group, activeGroup))
