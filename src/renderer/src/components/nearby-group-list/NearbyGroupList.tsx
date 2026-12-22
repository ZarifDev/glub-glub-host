import { faCircle } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, StoredRepo } from '../../../../shared/contract'
import { ActionRow } from '../action-row/ActionRow'
import { ListGroup } from '../list-group/ListGroup'

interface NearbyGroupListProps {
  groups: NearbyGroup[]
  isBusy: boolean
  onJoin: (repo: StoredRepo) => void
}

const describeOwner = (group: NearbyGroup): string => `${group.repo.owner}${group.isOwnerOnline ? '' : ' (offline)'}`
const groupTone = (group: NearbyGroup) => (group.isOwnerOnline ? 'success' : 'muted')

export function NearbyGroupList({ groups, isBusy, onJoin }: NearbyGroupListProps) {
  return (
    <ListGroup title="Servidores na rede">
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
