import type { Group } from '../../../../shared/contract'
import { ConfirmAction } from '../confirm-action/ConfirmAction'
import { ListGroup } from '../list-group/ListGroup'
import { describeRemovals } from './describe-removals'
import type { ServerRemoval } from './use-server-removal'

interface ServerRemovalActionsProps {
  server: Group
  isOwner: boolean
  isDisabled: boolean
  removal: ServerRemoval
}

export function ServerRemovalActions({ server, isOwner, isDisabled, removal }: ServerRemovalActionsProps) {
  return (
    <ListGroup isPlain>
      {describeRemovals(server, isOwner, removal).map((action) => (
        <ConfirmAction key={action.label} {...action} isReadingRequired isDisabled={isDisabled} />
      ))}
    </ListGroup>
  )
}
