import { faCrown, faShieldHalved, faUserGear } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useState, type MouseEvent } from 'react'
import type { GroupMember } from '../../../../shared/contract'
import { repoKey } from '../../../../shared/world-repo'
import { skipMouseFocus } from '../../components/button/skip-mouse-focus'
import { ContextMenu, type MenuPosition } from '../../components/context-menu/ContextMenu'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { memberMenuItems } from '../../components/member-menu/member-menu-items'
import { RemovalSlot } from '../../components/removal-slot/RemovalSlot'
import { describePresence, isPresent } from '../../components/member-menu/member-presence'
import { MemberPicture } from './MemberPicture'
import { useMemberActions, type MemberAccess } from '../../components/member-menu/use-member-actions'

interface MemberRowProps {
  member: GroupMember
  loginsInGame: string[]
  access: MemberAccess
  onOpen: () => void
}

/** A click opens the member's page; the right button brings the quick actions. */
export function MemberRow({ member, loginsInGame, access, onOpen }: MemberRowProps) {
  const actions = useMemberActions(member, access)
  const [menuPosition, setMenuPosition] = useState<MenuPosition>()
  const present = isPresent(member, loginsInGame)
  const name = member.playerName ?? member.login
  const openMenu = (event: MouseEvent) => {
    event.preventDefault()
    setMenuPosition({ x: event.clientX, y: event.clientY })
  }
  return (
    <>
      <RemovalSlot title="Remover do servidor" warning={actions.removalWarning} confirmLabel="Remover" removalKey={`${repoKey(access.group)}/${member.login}`} onRemove={actions.remove}>
        {(askRemoval) => (
          <>
            <button className="list-row member-row" type="button" onMouseDown={skipMouseFocus} onClick={onOpen} onContextMenu={openMenu}>
              <MemberPicture member={member} isPresent={present} size="medium" />
              <span className="member-row-text">
                <span className="member-row-name">
                  <span>{name}</span>
                  {member.isOwner && <FontAwesomeIcon className="tone-warning" icon={faCrown} title="Dono" />}
                  {!member.isOwner && member.isOperator && <FontAwesomeIcon className="tone-muted" icon={faShieldHalved} title="Operador" />}
                </span>
                <span className={`member-row-presence ${present ? 'tone-success' : 'tone-muted'}`}>{describePresence(member, loginsInGame)}</span>
              </span>
              <FontAwesomeIcon className="row-trailing-icon tone-muted" icon={faUserGear} />
            </button>
            {menuPosition && <ContextMenu position={menuPosition} items={memberMenuItems(member, actions, { onOpen, onAskRemoval: askRemoval })} onClose={() => setMenuPosition(undefined)} />}
          </>
        )}
      </RemovalSlot>
      <ErrorMessage message={actions.errorMessage} />
    </>
  )
}
