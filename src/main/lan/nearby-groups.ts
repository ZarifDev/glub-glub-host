import type { GroupActivity, NearbyGroup, StoredRepo, WorldRepo } from '../../shared/contract'
import type { HostedActivity } from '../../shared/session-phases'

export interface AnnouncedGroup {
  repo: StoredRepo
  radminNetwork: string
  playerName: string
  isOwner: boolean
  login?: string
  loginsInGame?: string[]
  activity?: HostedActivity
  /** Radmin address the announcement came from. */
  address?: string
}

const groupKey = ({ owner, name }: WorldRepo): string => `${owner}/${name}`.toLowerCase()

export function summarizeGroupActivity(announcements: AnnouncedGroup[]): GroupActivity[] {
  const activityByGroup = new Map<string, GroupActivity>()
  for (const { repo, activity, login, loginsInGame = [] } of announcements) {
    if (!activity && loginsInGame.length === 0) continue
    const key = groupKey(repo)
    const previous = activityByGroup.get(key)
    activityByGroup.set(key, {
      repo,
      activity: activity ?? previous?.activity,
      hostLogin: activity ? login : previous?.hostLogin,
      loginsInGame: [...new Set([...(previous?.loginsInGame ?? []), ...loginsInGame])]
    })
  }
  return [...activityByGroup.values()]
}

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
