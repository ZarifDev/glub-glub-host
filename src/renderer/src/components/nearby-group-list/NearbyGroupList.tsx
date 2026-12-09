import { faCircle, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, WorldRepo } from '../../../../shared/contract'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { IconBadge } from '../icon-badge/IconBadge'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import { Spinner } from '../spinner/Spinner'
import './nearby-group-list.css'

interface NearbyGroupListProps {
  groups: NearbyGroup[]
  isBusy: boolean
  onJoin: (repo: WorldRepo) => void
}

const describeOwner = (group: NearbyGroup): string => `${group.repo.owner}${group.isOwnerOnline ? '' : ' (offline)'}`

export function NearbyGroupList({ groups, isBusy, onJoin }: NearbyGroupListProps) {
  if (groups.length === 1) return <FeaturedGroup group={groups[0]} isBusy={isBusy} onJoin={onJoin} />
  return (
    <ListGroup>
      {groups.map((group) => (
        <ListRow
          key={`${group.repo.owner}/${group.repo.name}`}
          label={group.repo.name}
          value={describeOwner(group)}
          icon={faCircle}
          iconTone={group.isOwnerOnline ? 'success' : 'muted'}
          isDisabled={isBusy}
          onClick={() => onJoin(group.repo)}
        />
      ))}
    </ListGroup>
  )
}

function FeaturedGroup({ group, isBusy, onJoin }: { group: NearbyGroup; isBusy: boolean; onJoin: (repo: WorldRepo) => void }) {
  return (
    <button className="featured-group" type="button" disabled={isBusy} onMouseDown={skipMouseFocus} onClick={() => onJoin(group.repo)}>
      {isBusy ? <Spinner className="tone-accent" /> : <IconBadge icon={faUserGroup} tone={group.isOwnerOnline ? 'success' : 'muted'} />}
      <span className="featured-group-name">{group.repo.name}</span>
      <span className="featured-group-owner">{describeOwner(group)}</span>
    </button>
  )
}
