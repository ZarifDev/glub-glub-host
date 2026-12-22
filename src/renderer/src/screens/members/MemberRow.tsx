import { faUserMinus, faUserShield } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GroupMember, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Avatar } from '../../components/avatar/Avatar'
import { ConfirmDialog } from '../../components/confirm-action/ConfirmDialog'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { IconButton } from '../../components/icon-button/IconButton'
import { InfoRow } from '../../components/info-row/InfoRow'
import { useAsyncAction } from '../../hooks/use-async-action'

interface MemberRowProps {
  group: WorldRepo
  member: GroupMember
  canManage: boolean
  isRemoveBlocked: boolean
  onChanged: () => void
}

const memberStatus = ({ isOwner, isOperator, isOnline }: GroupMember): string =>
  [isOwner ? 'Dono' : isOperator ? 'Operador' : undefined, isOnline ? 'Online' : 'Offline'].filter(Boolean).join(' · ')

export function MemberRow({ group, member, canManage, isRemoveBlocked, onChanged }: MemberRowProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [isRemoving, setIsRemoving] = useState(false)
  const change = (task: () => Promise<void>) =>
    run(async () => {
      await task()
      onChanged()
    })
  const remove = () => {
    setIsRemoving(false)
    void change(() => hostApi.removeMember(group, member.login))
  }

  return (
    <>
      <InfoRow
        leading={<Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} />}
        label={member.playerName ?? member.login}
        value={memberStatus(member)}
        valueTone={member.isOnline ? 'success' : 'muted'}
      >
        {canManage && (
          <>
            <IconButton icon={faUserShield} label={member.isOperator ? 'Tirar operador' : 'Tornar operador'} isDisabled={isBusy} isDestructive={member.isOperator} onClick={() => void change(() => hostApi.setOperator(group, member.login, !member.isOperator))} />
            <IconButton icon={faUserMinus} label="Remover do servidor" isDestructive isDisabled={isRemoveBlocked || isBusy} onClick={() => setIsRemoving(true)} />
          </>
        )}
      </InfoRow>
      {isRemoving && (
        <ConfirmDialog title="Remover do servidor" warning={`${member.login} perde o acesso ao servidor. Remova também no Radmin.`} confirmLabel="Remover" onConfirm={remove} onCancel={() => setIsRemoving(false)} />
      )}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
