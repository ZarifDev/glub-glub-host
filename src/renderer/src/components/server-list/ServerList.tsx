import type { Group, GroupActivity, WorldRepo } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { isSameRepo } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { useSubscription } from '../../hooks/use-subscription'
import { ServerHighlight } from '../server-highlight/ServerHighlight'
import { ServerItem } from './ServerItem'
import './server-list.css'

const NO_LOGINS: string[] = []
const NO_GROUP_ACTIVITY: GroupActivity[] = []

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
  const selectedIndex = servers.findIndex((server) => isSameRepo(server, selectedServer))
  return (
    <nav className="server-list" aria-label="Servidores">
      <ServerHighlight activeIndex={selectedIndex} itemCount={servers.length} />
      {servers.map((server, index) => {
        const isActive = index === selectedIndex
        const observed = groups.find(({ repo }) => isSameRepo(repo, server))
        const localActivity = isActive ? selectedActivity : undefined
        const isLocal = isActive && isLocalSession
        const observedActivity = observed?.activity ?? (observed?.loginsInGame.length ? 'open' : undefined)
        const activity = isLocal || localActivity === 'stopping' ? localActivity : observedActivity ?? localActivity
        return (
          <ServerItem
            key={`${server.owner}/${server.name}`}
            server={server}
            accountLogin={accountLogin}
            isActive={isActive}
            activity={activity}
            loginsInGame={isLocal ? loginsInGame : observed?.loginsInGame ?? (isActive ? loginsInGame : NO_LOGINS)}
            pictureKey={pictureKey}
            isDisabled={isDisabled && !isActive}
            onSelect={() => onSelect(server)}
          />
        )
      })}
    </nav>
  )
}
