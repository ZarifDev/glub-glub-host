import { faCheck, faKey, faPlus } from '@fortawesome/free-solid-svg-icons'
import type { Group, WorldRepo } from '../../../../shared/contract'
import { isSameRepo } from '../../../../shared/world-repo'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'

interface GroupSwitcherListProps {
  groups: Group[]
  activeGroup: WorldRepo
  isDisabled: boolean
  onSwitch: (repo: WorldRepo) => void
  onCreate: () => void
  onJoinAnother: () => void
}

export function GroupSwitcherList({ groups, activeGroup, isDisabled, onSwitch, onCreate, onJoinAnother }: GroupSwitcherListProps) {
  return (
    <ListGroup>
      {groups.map((group) => {
        const isActive = isSameRepo(group, activeGroup)
        return (
          <ListRow
            key={`${group.owner}/${group.name}`}
            label={group.name}
            value={group.owner}
            trailingIcon={isActive ? faCheck : undefined}
            trailingTone="accent"
            isDisabled={isDisabled || isActive}
            onClick={() => onSwitch(group)}
          />
        )
      })}
      <ListRow label="Novo grupo" icon={faPlus} isDisabled={isDisabled} onClick={onCreate} />
      <ListRow label="Entrar em outro" icon={faKey} isDisabled={isDisabled} onClick={onJoinAnother} />
    </ListGroup>
  )
}
