import type { Group } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { useServerSummary } from '../../hooks/use-server-summary'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ServerAvatars } from './ServerAvatars'
import './server-item.css'

const MODPACK_LABEL = 'ModPack'
const VANILLA_LABEL = 'Vanilla'
const ACTIVITY_LABEL: Record<ServerActivity, string> = { closed: 'Desligado', open: 'Aberto', transferring: 'Sincronizando' }

interface ServerItemProps {
  server: Group
  isActive: boolean
  activity: ServerActivity
  loginsInGame: string[]
  /** Changes with this player's picture, so the card loads again. */
  pictureKey: string
  isDisabled: boolean
  onSelect: () => void
}

export function ServerItem({ server, isActive, activity, loginsInGame, pictureKey, isDisabled, onSelect }: ServerItemProps) {
  const summary = useServerSummary(server, [pictureKey, ...loginsInGame].join(), isActive)
  const hasMods = summary ? summary.info.mods !== undefined : server.hasMods
  const kind = hasMods ? MODPACK_LABEL : VANILLA_LABEL
  return (
    <button
      className={`server-item${isActive ? ' server-item-active' : ''}`}
      type="button"
      aria-current={isActive || undefined}
      disabled={isDisabled}
      onMouseDown={skipMouseFocus}
      onClick={isActive ? undefined : onSelect}
    >
      <span className="server-item-title">
        <span className="server-item-name">{server.name}</span>
        <span className="server-item-status" data-activity={activity} role="img" aria-label={ACTIVITY_LABEL[activity]} />
      </span>
      <span className="server-item-detail">{summary ? `${summary.info.minecraftVersion} - ${kind}` : kind}</span>
      {summary && <ServerAvatars members={summary.members} loginsInGame={loginsInGame} />}
    </button>
  )
}
