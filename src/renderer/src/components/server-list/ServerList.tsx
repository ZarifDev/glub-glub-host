import { useMemo } from 'react'
import type { Group, GroupActivity, GroupMember, WorldRepo } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { isSameRepo, repoKey } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { useSubscription } from '../../hooks/use-subscription'
import { useVisibleRefresh } from '../../hooks/use-visible-refresh'
import type { MenuPosition } from '../context-menu/ContextMenu'
import { ServerHighlight } from '../server-highlight/ServerHighlight'
import { ServerItem } from './ServerItem'
import './server-list.css'

const NO_LOGINS: string[] = []
const NO_GROUP_ACTIVITY: GroupActivity[] = []
const ACTIVITY_REFRESH_INTERVAL_MS = MS_PER_MINUTE
const SUMMARY_REFRESH_INTERVAL_MS = 5 * MS_PER_MINUTE

interface ServerListProps {
  servers: Group[]
  accountLogin: string
  /** None while a new one is being made. */
  selectedServer?: WorldRepo
  /** Asked for and not open yet: the list already shows it as chosen. */
  pendingServer?: WorldRepo
  selectedActivity: ServerActivity
  isLocalSession: boolean
  loginsInGame: string[]
  pictureKey: string
  isDisabled: boolean
  removingServer?: WorldRepo
  onSelect: (server: WorldRepo) => void
  onServerMenu: (server: Group, position: MenuPosition) => void
  onOpenMember: (server: WorldRepo, login?: string) => void
  onMemberMenu: (server: WorldRepo, member: GroupMember, position: MenuPosition) => void
}

export function ServerList({ servers, accountLogin, selectedServer, pendingServer, selectedActivity, isLocalSession, loginsInGame, pictureKey, isDisabled, removingServer, onSelect, onServerMenu, onOpenMember, onMemberMenu }: ServerListProps) {
  const groups = useSubscription(hostApi.onGroupActivity, NO_GROUP_ACTIVITY)
  const activityByGroup = useMemo(() => new Map(groups.map((group) => [repoKey(group.repo), group])), [groups])
  const activityRefresh = useVisibleRefresh(ACTIVITY_REFRESH_INTERVAL_MS)
  const summaryRefresh = useVisibleRefresh(SUMMARY_REFRESH_INTERVAL_MS)
  const selectedIndex = selectedServer ? servers.findIndex((server) => isSameRepo(server, selectedServer)) : -1
  const highlightedIndex = pendingServer ? servers.findIndex((server) => isSameRepo(server, pendingServer)) : selectedIndex
  return (
    <nav className="server-list" aria-label="Servidores">
      {highlightedIndex >= 0 && <ServerHighlight activeIndex={highlightedIndex} itemCount={servers.length} />}
      {servers.map((server, index) => {
        const isActive = index === selectedIndex
        const isHighlighted = index === highlightedIndex
        const observed = activityByGroup.get(repoKey(server))
        const localActivity = isActive ? selectedActivity : undefined
        const isLocal = isActive && isLocalSession
        return (
          <ServerItem
            key={`${accountLogin}/${server.owner}/${server.name}`}
            server={server}
            accountLogin={accountLogin}
            isActive={isActive}
            isHighlighted={isHighlighted}
            activity={localActivity}
            observed={observed}
            activityRefresh={activityRefresh}
            summaryRefresh={summaryRefresh}
            loginsInGame={isLocal ? loginsInGame : localActivity === 'closed' ? NO_LOGINS : observed?.loginsInGame ?? (isActive ? loginsInGame : NO_LOGINS)}
            pictureKey={pictureKey}
            isDisabled={isDisabled && !isHighlighted}
            isRemoving={removingServer !== undefined && isSameRepo(server, removingServer)}
            onSelect={() => onSelect(server)}
            onMenu={(position) => onServerMenu(server, position)}
            onOpenMember={(login) => onOpenMember(server, login)}
            onMemberMenu={(member, position) => onMemberMenu(server, member, position)}
          />
        )
      })}
    </nav>
  )
}
