import { faCircle, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, WorldRepo } from '../../../../shared/contract'
import { ActionRow } from '../action-row/ActionRow'
import { Button } from '../button/Button'
import { ListGroup } from '../list-group/ListGroup'
import { StatePanel } from '../state-panel/StatePanel'

interface NearbyGroupListProps {
  groups: NearbyGroup[]
  isBusy: boolean
  onJoin: (repo: WorldRepo) => void
}

const describeOwner = (group: NearbyGroup): string => `${group.repo.owner}${group.isOwnerOnline ? '' : ' (offline)'}`
const groupTone = (group: NearbyGroup) => (group.isOwnerOnline ? 'success' : 'muted')

export function NearbyGroupList({ groups, isBusy, onJoin }: NearbyGroupListProps) {
  if (groups.length === 1) {
    const [group] = groups
    return (
      <StatePanel icon={faUserGroup} tone={groupTone(group)} title={group.repo.name} detail={describeOwner(group)}>
        <Button label="Pedir para entrar" isBusy={isBusy} onClick={() => onJoin(group.repo)} />
      </StatePanel>
    )
  }
  return (
    <ListGroup title="Grupos na rede">
      {groups.map((group) => (
        <ActionRow
          key={`${group.repo.owner}/${group.repo.name}`}
          label={group.repo.name}
          detail={describeOwner(group)}
          icon={faCircle}
          tone={groupTone(group)}
          isDisabled={isBusy}
          onClick={() => onJoin(group.repo)}
        />
      ))}
    </ListGroup>
  )
}
