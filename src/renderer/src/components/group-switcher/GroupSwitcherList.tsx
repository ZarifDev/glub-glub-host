import { faCheck, faKey, faPlus } from '@fortawesome/free-solid-svg-icons'
import type { Group, WorldRepo } from '../../../../shared/contract'
import { isSameRepo } from '../../../../shared/world-repo'
import { ActionRow } from '../action-row/ActionRow'
import { ListGroup } from '../list-group/ListGroup'

interface GroupSwitcherListProps {
  groups: Group[]
  activeGroup: WorldRepo
  isDisabled: boolean
  onSwitch: (repo: WorldRepo) => void
  onClose: () => void
  onCreate: () => void
  onJoinAnother: () => void
}

export function GroupSwitcherList({ groups, activeGroup, isDisabled, onSwitch, onClose, onCreate, onJoinAnother }: GroupSwitcherListProps) {
  return (
    <ListGroup>
      {groups.map((group) => {
        const isActive = isSameRepo(group, activeGroup)
        return (
          <ActionRow
            key={`${group.owner}/${group.name}`}
            label={group.name}
            detail={group.owner}
            trailingIcon={isActive ? faCheck : undefined}
            isDisabled={isDisabled && !isActive}
            onClick={isActive ? onClose : () => onSwitch(group)}
          />
        )
      })}
      <ActionRow label="Novo grupo" icon={faPlus} isDisabled={isDisabled} onClick={onCreate} />
      <ActionRow label="Entrar em outro" icon={faKey} isDisabled={isDisabled} onClick={onJoinAnother} />
    </ListGroup>
  )
}
