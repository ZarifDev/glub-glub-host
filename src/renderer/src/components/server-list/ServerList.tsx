import { useMemo } from 'react'
import type { Group, GroupActivity, WorldRepo } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { isSameRepo, repoKey } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { useSubscription } from '../../hooks/use-subscription'
import { useVisibleRefresh } from '../../hooks/use-visible-refresh'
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
  selectedServer: WorldRepo
  selectedActivity: ServerActivity
  isLocalSession: boolean
  loginsInGame: string[]
  pictureKey: string
  isDisabled: boolean
  onSelect: (server: WorldRepo) => void
}

export function ServerList({ servers, accountLogin, selectedServer, selectedActivity, isLocalSession, loginsInGame, pictureKey, isDisabled, onSelect }: ServerListProps) {
  const groups = useSubscription(hostApi.onGroupActivity, NO_GROUP_ACTIVITY)
  const activityByGroup = useMemo(() => new Map(groups.map((group) => [repoKey(group.repo), group])), [groups])
  const activityRefresh = useVisibleRefresh(ACTIVITY_REFRESH_INTERVAL_MS)
  const summaryRefresh = useVisibleRefresh(SUMMARY_REFRESH_INTERVAL_MS)
  const selectedIndex = servers.findIndex((server) => isSameRepo(server, selectedServer))
  return (
    <nav className="server-list" aria-label="Servidores">
      {selectedIndex >= 0 && <ServerHighlight activeIndex={selectedIndex} itemCount={servers.length} />}
      {servers.map((server, index) => {
        const isActive = index === selectedIndex
        const observed = activityByGroup.get(repoKey(server))
        const localActivity = isActive ? selectedActivity : undefined
        const isLocal = isActive && isLocalSession
        return (
          <ServerItem
            key={`${accountLogin}/${server.owner}/${server.name}`}
            server={server}
            accountLogin={accountLogin}
            isActive={isActive}
            activity={localActivity}
            observed={observed}
            activityRefresh={activityRefresh}
            summaryRefresh={summaryRefresh}
            loginsInGame={isLocal ? loginsInGame : localActivity === 'closed' ? NO_LOGINS : observed?.loginsInGame ?? (isActive ? loginsInGame : NO_LOGINS)}
            pictureKey={pictureKey}
            isDisabled={isDisabled && !isActive}
            onSelect={() => onSelect(server)}
          />
        )
      })}
    </nav>
  )
}
