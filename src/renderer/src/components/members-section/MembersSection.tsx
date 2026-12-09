import { faRotateRight, faUserPlus } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useState } from 'react'
import type { GroupMember } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { Avatar } from '../avatar/Avatar'
import { ConfirmRow } from '../confirm-row/ConfirmRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import { TextFieldRow } from '../text-field-row/TextFieldRow'

const loadGroupInfo = () => hostApi.getGroupInfo()

const memberStatus = ({ isOwner, permission, isOnline }: GroupMember): string =>
  [isOwner ? 'Dono' : permission === 'admin' ? 'Admin' : undefined, isOnline ? 'Online' : 'Offline'].filter(Boolean).join(' · ')

interface MembersSectionProps {
  isOwner: boolean
  isRemoveBlocked: boolean
}

export function MembersSection({ isOwner, isRemoveBlocked }: MembersSectionProps) {
  const [reloadCount, setReloadCount] = useState(0)
  // reloadCount changes the loader identity, which makes the hook load again.
  const loadMembers = useCallback(() => hostApi.listMembers(), [reloadCount])
  const loadInvites = useCallback(() => hostApi.listInvites(), [reloadCount])
  const { value: members, errorMessage } = useLoadedValue(loadMembers)
  const { value: invites } = useLoadedValue(loadInvites, isOwner)
  const { value: info } = useLoadedValue(loadGroupInfo, isOwner)
  const [newLogin, setNewLogin] = useState('')
  const action = useAsyncAction()

  const runAndReload = (task: () => Promise<void>) =>
    action.run(async () => {
      await task()
      setReloadCount((count) => count + 1)
    })
  const invite = () => runAndReload(async () => {
    await hostApi.addMember(newLogin)
    setNewLogin('')
  })

  if (errorMessage) return <ErrorMessage message={errorMessage} />
  if (!members) return null
  const canChangePermissions = isOwner && info?.canChangePermissions === true
  return (
    <>
      <ListGroup title="Membros">
        {members.map((member) =>
          isOwner && !member.isOwner ? (
            <ConfirmRow
              key={member.login}
              leading={<Avatar login={member.login} />}
              label={member.login}
              action={memberStatus(member)}
              confirmLabel={`Remover ${member.login}`}
              isDisabled={isRemoveBlocked || action.isBusy}
              onConfirm={() => void runAndReload(() => hostApi.removeMember(member.login))}
            />
          ) : (
            <ListRow key={member.login} leading={<Avatar login={member.login} />} label={member.login} value={memberStatus(member)} />
          )
        )}
        {canChangePermissions &&
          members
            .filter((member) => !member.isOwner)
            .map((member) => (
              <ListRow
                key={`permission-${member.login}`}
                label={member.login}
                action={member.permission === 'admin' ? 'Tirar admin' : 'Tornar admin'}
                isDisabled={action.isBusy}
                onClick={() =>
                  void runAndReload(() => hostApi.setMemberPermission(member.login, member.permission === 'admin' ? 'push' : 'admin'))
                }
              />
            ))}
      </ListGroup>
      {isOwner && (
        <ListGroup title="Convidar">
          <TextFieldRow label="Login do GitHub" value={newLogin} onChange={setNewLogin} />
          <ListRow label="Convidar" icon={faUserPlus} isBusy={action.isBusy} isDisabled={newLogin.trim() === ''} onClick={() => void invite()} />
          {invites?.map((pending) => (
            <ListRow
              key={pending.login}
              leading={<Avatar login={pending.login} />}
              label={pending.login}
              value={pending.isExpired ? 'Expirado' : 'Pendente'}
              trailingIcon={faRotateRight}
              isDisabled={action.isBusy}
              onClick={() => void runAndReload(() => hostApi.reinvite(pending.login))}
            />
          ))}
        </ListGroup>
      )}
      <ErrorMessage message={action.errorMessage} />
    </>
  )
}
