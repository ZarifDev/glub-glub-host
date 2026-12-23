import { useState } from 'react'
import type { GroupMember, WorldRepo } from '../../../../shared/contract'
import { isActivePhase } from '../../../../shared/session-phases'
import { isOwnedBy } from '../../../../shared/world-repo'
import { useSessionStatus } from '../../hooks/use-session-status'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { ContextMenu, type MenuPosition } from '../context-menu/ContextMenu'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { memberMenuItems } from './member-menu-items'
import { useMemberActions } from './use-member-actions'

export interface MemberMenuTarget {
  server: WorldRepo
  member: GroupMember
  position: MenuPosition
}

interface ServerMemberMenuProps {
  target: MemberMenuTarget
  selfLogin: string
  onOpen: () => void
}

/** The menu of a picture in the server list; it stays mounted for the question and the error that may follow. */
export function ServerMemberMenu({ target: { server, member, position }, selfLogin, onOpen }: ServerMemberMenuProps) {
  const [isOpen, setIsOpen] = useState(true)
  const [isAsking, setIsAsking] = useState(false)
  const { phase } = useSessionStatus(server)
  const actions = useMemberActions(member, { group: server, selfLogin, isOwner: isOwnedBy(server, selfLogin), isRemoveBlocked: isActivePhase(phase), onChanged: () => {} })
  const remove = async () => {
    setIsAsking(false)
    const drop = await actions.remove()
    drop?.()
  }

  return (
    <>
      {isOpen && <ContextMenu position={position} items={memberMenuItems(member, actions, { onOpen, onAskRemoval: () => setIsAsking(true) })} onClose={() => setIsOpen(false)} />}
      {isAsking && <ConfirmDialog title="Remover do servidor" warning={actions.removalWarning} confirmLabel="Remover" onConfirm={() => void remove()} onCancel={() => setIsAsking(false)} />}
      <ErrorMessage message={actions.errorMessage} />
    </>
  )
}
