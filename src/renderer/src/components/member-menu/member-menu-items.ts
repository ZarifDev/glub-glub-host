import { faRightFromBracket, faUserGear, faUserMinus, faUserShield } from '@fortawesome/free-solid-svg-icons'
import type { GroupMember } from '../../../../shared/contract'
import type { MenuItem } from '../context-menu/ContextMenu'
import type { useMemberActions } from './use-member-actions'

interface MenuRequests {
  onOpen: () => void
  onAskRemoval: () => void
}

/** The quick actions of a person, only those this account may take. */
export function memberMenuItems(member: GroupMember, actions: ReturnType<typeof useMemberActions>, { onOpen, onAskRemoval }: MenuRequests): MenuItem[] {
  const items: MenuItem[] = [{ label: 'Gerenciar', icon: faUserGear, onSelect: onOpen }]
  if (actions.canKick) items.push({ label: 'Expulsar do jogo', icon: faRightFromBracket, isDestructive: true, onSelect: actions.kick })
  if (!actions.canManage) return items
  return [
    ...items,
    { label: member.isOperator ? 'Remover operador' : 'Tornar operador', icon: faUserShield, onSelect: () => actions.setOperator(!member.isOperator) },
    { label: 'Remover do servidor', icon: faUserMinus, isDestructive: true, isDisabled: !actions.canRemove, onSelect: onAskRemoval }
  ]
}
