import type { Group } from '../../../../shared/contract'
import type { ServerActivity } from '../../../../shared/session-phases'
import { useGroupActivity } from '../../hooks/use-group-activity'
import { useServerSummary } from '../../hooks/use-server-summary'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ServerAvatars } from './ServerAvatars'
import './server-item.css'

const MODPACK_LABEL = 'ModPack'
const VANILLA_LABEL = 'Vanilla'
const ACTIVITY_LABEL: Record<ServerActivity, string> = {
  closed: 'Desligado',
  starting: 'Abrindo',
  open: 'Aberto',
  stopping: 'Parando',
  transferring: 'Sincronizando',
  unreachable: 'Sem resposta'
}

interface ServerItemProps {
  server: Group
  accountLogin: string
  isActive: boolean
  activity?: ServerActivity
  observedActivity?: ServerActivity
  activityRefresh: number
  summaryRefresh: number
  loginsInGame: string[]
  /** Changes with this player's picture, so the card loads again. */
  pictureKey: string
  isDisabled: boolean
  onSelect: () => void
}

export function ServerItem({ server, accountLogin, isActive, activity, observedActivity, activityRefresh, summaryRefresh, loginsInGame, pictureKey, isDisabled, onSelect }: ServerItemProps) {
  const groupActivity = useGroupActivity(server, !isActive, activityRefresh, observedActivity)
  const shownActivity = activity ?? groupActivity
  const { info, members } = useServerSummary(server, accountLogin, pictureKey, summaryRefresh)
  const hasMods = info ? info.mods !== undefined : server.hasMods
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
        <span className="server-item-status" data-activity={shownActivity} role="img" aria-label={shownActivity ? ACTIVITY_LABEL[shownActivity] : 'Status indisponível'} />
      </span>
      <span className="server-item-detail">{info ? `${info.minecraftVersion} - ${kind}` : kind}</span>
      {members && <ServerAvatars members={members} loginsInGame={loginsInGame} />}
    </button>
  )
}
