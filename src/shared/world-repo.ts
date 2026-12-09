import type { LocalProfile, WorldRepo } from './contract'

export const isSameRepo = (repo: WorldRepo, other: WorldRepo): boolean =>
  repo.owner.toLowerCase() === other.owner.toLowerCase() && repo.name.toLowerCase() === other.name.toLowerCase()

export const findActiveGroup = ({ groups, activeGroup }: Pick<LocalProfile, 'groups' | 'activeGroup'>): LocalProfile['groups'][number] | undefined =>
  activeGroup && groups.find((group) => isSameRepo(group, activeGroup))
