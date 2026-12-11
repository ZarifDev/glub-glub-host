import type { NearbyGroup, WorldRepo } from '../../shared/contract'

export interface AnnouncedGroup {
  repo: WorldRepo
  radminNetwork: string
  playerName: string
  isOwner: boolean
  login?: string
  loginsInGame?: string[]
  /** Radmin address the announcement came from. */
  address?: string
}

const groupKey = ({ owner, name }: WorldRepo): string => `${owner}/${name}`.toLowerCase()

/** One entry per repository; the owner's own announcement wins because its network name is authoritative. */
export function summarizeNearbyGroups(announcements: AnnouncedGroup[]): NearbyGroup[] {
  const byGroup = new Map<string, AnnouncedGroup>()
  for (const announcement of announcements) {
    const key = groupKey(announcement.repo)
    const current = byGroup.get(key)
    if (!current || (announcement.isOwner && !current.isOwner)) byGroup.set(key, announcement)
  }
  return [...byGroup.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([, chosen]) => ({
      repo: chosen.repo,
      radminNetwork: chosen.radminNetwork,
      announcedBy: chosen.playerName,
      isOwnerOnline: chosen.isOwner
    }))
}
