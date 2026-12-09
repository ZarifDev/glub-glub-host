import { useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { Avatar } from '../avatar/Avatar'
import { ConfirmRow } from '../confirm-row/ConfirmRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'

const loadMembers = () => hostApi.listMembers()

interface MembersSectionProps {
  canRemove: boolean
  isRemoveBlocked: boolean
}

export function MembersSection({ canRemove, isRemoveBlocked }: MembersSectionProps) {
  const { value: members, errorMessage } = useLoadedValue(loadMembers)
  const [removedLogins, setRemovedLogins] = useState<string[]>([])
  const removal = useAsyncAction()

  const remove = (login: string) =>
    removal.run(async () => {
      await hostApi.removeMember(login)
      setRemovedLogins((removed) => [...removed, login])
    })

  if (errorMessage) return <ErrorMessage message={errorMessage} />
  if (!members) return null
  return (
    <>
      <ListGroup title="Membros">
        {members
          .filter(({ login }) => !removedLogins.includes(login))
          .map(({ login, isOwner }) =>
            canRemove && !isOwner ? (
              <ConfirmRow
                key={login}
                leading={<Avatar login={login} />}
                label={login}
                action="Remover"
                confirmLabel={`Remover ${login}`}
                isDisabled={isRemoveBlocked || removal.isBusy}
                onConfirm={() => void remove(login)}
              />
            ) : (
              <ListRow key={login} leading={<Avatar login={login} />} label={login} value={isOwner ? 'Dono' : undefined} />
            )
          )}
      </ListGroup>
      <ErrorMessage message={removal.errorMessage} />
    </>
  )
}
