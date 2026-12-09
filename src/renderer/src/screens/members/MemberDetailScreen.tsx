import { faUserMinus } from '@fortawesome/free-solid-svg-icons'
import type { GroupMember } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const loadGroupInfo = () => hostApi.getGroupInfo()

interface MemberDetailScreenProps {
  member: GroupMember
  isRemoveBlocked: boolean
  onChanged: () => void
  onBack: () => void
}

export function MemberDetailScreen({ member, isRemoveBlocked, onChanged, onBack }: MemberDetailScreenProps) {
  const { value: info } = useLoadedValue(loadGroupInfo)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const isAdmin = member.permission === 'admin'

  const togglePermission = () =>
    run(async () => {
      await hostApi.setMemberPermission(member.login, isAdmin ? 'push' : 'admin')
      onChanged()
    })
  const remove = () =>
    run(async () => {
      await hostApi.removeMember(member.login)
      onChanged()
      onBack()
    })

  return (
    <Screen title={member.login} onBack={onBack}>
      <ListGroup>
        <InfoRow label="Função" value={isAdmin ? 'Admin' : 'Jogador'} />
        <InfoRow label="Estado" value={member.isOnline ? 'Online' : 'Offline'} valueTone={member.isOnline ? 'success' : 'muted'} />
      </ListGroup>
      {info?.canChangePermissions && (
        <Button label={isAdmin ? 'Tirar admin' : 'Tornar admin'} variant="secondary" isDisabled={isBusy} onClick={() => void togglePermission()} />
      )}
      <ListGroup>
        <ConfirmAction
          label="Remover do grupo"
          icon={faUserMinus}
          warning={`${member.login} perde o acesso ao mundo e ao servidor deste grupo.`}
          confirmLabel="Remover"
          isDisabled={isRemoveBlocked || isBusy}
          onConfirm={() => void remove()}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
