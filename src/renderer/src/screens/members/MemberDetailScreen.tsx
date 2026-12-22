import { faUserMinus, faUserShield } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GroupMember, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { useAsyncAction } from '../../hooks/use-async-action'

interface MemberDetailScreenProps {
  group: WorldRepo
  member: GroupMember
  isRemoveBlocked: boolean
  onChanged: () => void
  onBack: () => void
}

export function MemberDetailScreen({ group, member, isRemoveBlocked, onChanged, onBack }: MemberDetailScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  // Shown from what was just done: the list above still holds the member as it was.
  const [isOperator, setIsOperator] = useState(member.isOperator)

  const toggleOperator = () =>
    run(async () => {
      await hostApi.setOperator(group, member.login, !isOperator)
      setIsOperator(!isOperator)
      onChanged()
    })
  const remove = () =>
    run(async () => {
      await hostApi.removeMember(group, member.login)
      onChanged()
      onBack()
    })

  return (
    <Screen title={member.playerName ?? member.login} onBack={onBack}>
      <ListGroup>
        <InfoRow label="Função" value={isOperator ? 'Operador' : 'Jogador'} />
        <InfoRow label="Estado" value={member.isOnline ? 'Online' : 'Offline'} valueTone={member.isOnline ? 'success' : 'muted'} />
      </ListGroup>
      <ListGroup>
        <ActionRow label={isOperator ? 'Tirar operador' : 'Tornar operador'} icon={faUserShield} tone={isOperator ? 'danger' : 'accent'} isBusy={isBusy} onClick={() => void toggleOperator()} />
        <ConfirmAction
          label="Remover do servidor"
          icon={faUserMinus}
          warning={`${member.login} perde o acesso ao servidor. Remova também no Radmin.`}
          confirmLabel="Remover"
          isDisabled={isRemoveBlocked || isBusy}
          onConfirm={() => void remove()}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
