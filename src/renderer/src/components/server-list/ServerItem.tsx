import type { Group, GroupActivity, GroupMember } from '../../../../shared/contract'
import { describeServerActivity, type ServerActivity } from '../../../../shared/session-phases'
import { useGroupActivity } from '../../hooks/use-group-activity'
import { useSessionSnapshot, withAnnouncedActivity } from '../../hooks/use-session-status'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { useServerSummary } from '../../hooks/use-server-summary'
import type { MenuPosition } from '../context-menu/ContextMenu'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ServerAvatars } from './ServerAvatars'
import './server-item.css'

const MODPACK_LABEL = 'ModPack'
const VANILLA_LABEL = 'Vanilla'
const REMOVING_LABEL = 'Excluindo'
const ACTIVITY_LABEL: Record<ServerActivity, string> = {
  closed: 'Desligado',
  starting: 'Abrindo',
  open: 'Aberto',
  stopping: 'Parando',
  transferring: 'Sincronizando',
  backup: 'Criando backup',
  error: 'Erro',
  looking: 'Buscando servidor',
  unreachable: 'Sem resposta'
}

interface ServerItemProps {
  server: Group
  accountLogin: string
  isActive: boolean
  isHighlighted: boolean
  activity?: ServerActivity
  observed?: GroupActivity
  activityRefresh: number
  summaryRefresh: number
  loginsInGame: string[]
  /** Changes with this player's picture, so the card loads again. */
  pictureKey: string
  isDisabled: boolean
  /** On its way out, for good or from this PC. */
  isRemoving: boolean
  onSelect: () => void
  onMenu: (position: MenuPosition) => void
  onOpenMember: (login?: string) => void
  onMemberMenu: (member: GroupMember, position: MenuPosition) => void
}

export function ServerItem({ server, accountLogin, isActive, isHighlighted, activity, observed, activityRefresh, summaryRefresh, loginsInGame, pictureKey, isDisabled, isRemoving, onSelect, onMenu, onOpenMember, onMemberMenu }: ServerItemProps) {
  const groupActivity = useGroupActivity(server, !isActive, activityRefresh, observed?.activity)
  const status = withAnnouncedActivity(useSessionSnapshot(server), observed)
  const sync = useSyncStatus(server)
  const cachedActivity = describeServerActivity(status, sync.phase)
  const shownActivity = activity ?? (cachedActivity === 'looking' ? groupActivity ?? cachedActivity : cachedActivity)
  const { info, members } = useServerSummary(server, accountLogin, pictureKey, summaryRefresh)
  const hasMods = info ? info.mods !== undefined : server.hasMods
  const kind = hasMods ? MODPACK_LABEL : VANILLA_LABEL
  const detail = info ? `${info.minecraftVersion} - ${kind}` : kind
  return (
    <button
      className={`server-item${isHighlighted ? ' server-item-active' : ''}`}
      type="button"
      aria-current={isActive || undefined}
      disabled={isDisabled}
      onMouseDown={skipMouseFocus}
      onClick={isHighlighted ? undefined : onSelect}
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu({ x: event.clientX, y: event.clientY })
      }}
    >
      <span className="server-item-title">
        <span className="server-item-name">{server.name}</span>
        <span className="server-item-status" data-activity={shownActivity} role="img" aria-label={ACTIVITY_LABEL[shownActivity]} />
      </span>
      <span className="server-item-detail">{isRemoving ? REMOVING_LABEL : detail}</span>
      {members && <ServerAvatars members={members} loginsInGame={loginsInGame} onOpenMember={onOpenMember} onMemberMenu={onMemberMenu} />}
    </button>
  )
}
