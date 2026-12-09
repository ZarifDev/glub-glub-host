import { hostApi } from '../../app/glub-glub-host'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { Avatar } from '../avatar/Avatar'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'

const loadMembers = () => hostApi.listMembers()

export function MembersSection() {
  const { value: members, errorMessage } = useLoadedValue(loadMembers)
  if (errorMessage) return <ErrorMessage message={errorMessage} />
  if (!members) return null
  return (
    <ListGroup title="Membros">
      {members.map(({ login, isOwner }) => (
        <ListRow key={login} leading={<Avatar login={login} />} label={login} value={isOwner ? 'Dono' : undefined} />
      ))}
    </ListGroup>
  )
}
