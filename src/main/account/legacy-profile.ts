import type { WorldRepo } from '../../shared/contract'

interface GroupFields<Stored> {
  groups?: Stored[]
  group?: Stored
  activeGroup?: WorldRepo
}

/** Profiles saved before multiple groups held a single `group`: it becomes the only, active entry. */
export function migrateLegacyGroup<Stored extends WorldRepo>({
  groups,
  group,
  activeGroup
}: GroupFields<Stored>): { groups: Stored[]; activeGroup?: WorldRepo } {
  if (groups) return { groups, activeGroup }
  if (!group) return { groups: [] }
  return { groups: [group], activeGroup: { owner: group.owner, name: group.name } }
}
