import type { GroupInvite, NearbyGroup } from '../../shared/contract'

export interface AnnouncedGroup {
  invite: GroupInvite
  playerName: string
  isOwner: boolean
}

const groupKey = ({ owner, repo }: GroupInvite): string => `${owner}/${repo}`.toLowerCase()

/** One entry per repository; the owner's own announcement wins because its invite is authoritative. */
export function summarizeNearbyGroups(announcements: AnnouncedGroup[]): NearbyGroup[] {
  const byGroup = new Map<string, AnnouncedGroup>()
  for (const announcement of announcements) {
    const key = groupKey(announcement.invite)
    const current = byGroup.get(key)
    if (!current || (announcement.isOwner && !current.isOwner)) byGroup.set(key, announcement)
  }
  return [...byGroup.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([, chosen]) => ({ invite: chosen.invite, announcedBy: chosen.playerName, isOwnerOnline: chosen.isOwner }))
}
