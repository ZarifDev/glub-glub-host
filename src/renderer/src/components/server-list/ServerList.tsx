import type { Group, WorldRepo } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { isSameRepo } from '../../../../shared/world-repo'
import { ServerHighlight } from '../server-highlight/ServerHighlight'
import { ServerItem } from './ServerItem'
import './server-list.css'

const NO_LOGINS: string[] = []

interface ServerListProps {
  servers: Group[]
  selectedServer: WorldRepo
  selectedActivity: ServerActivity
  loginsInGame: string[]
  pictureKey: string
  isDisabled: boolean
  onSelect: (server: WorldRepo) => void
}

export function ServerList({ servers, selectedServer, selectedActivity, loginsInGame, pictureKey, isDisabled, onSelect }: ServerListProps) {
  const selectedIndex = servers.findIndex((server) => isSameRepo(server, selectedServer))
  return (
    <nav className="server-list" aria-label="Servidores">
      <ServerHighlight activeIndex={selectedIndex} itemCount={servers.length} />
      {servers.map((server, index) => {
        const isActive = index === selectedIndex
        return (
          <ServerItem
            key={`${server.owner}/${server.name}`}
            server={server}
            isActive={isActive}
            activity={isActive ? selectedActivity : 'closed'}
            loginsInGame={isActive ? loginsInGame : NO_LOGINS}
            pictureKey={pictureKey}
            isDisabled={isDisabled && !isActive}
            onSelect={() => onSelect(server)}
          />
        )
      })}
    </nav>
  )
}
