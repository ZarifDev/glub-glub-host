import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import type { StoredRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { useAsyncAction } from '../../hooks/use-async-action'

interface LeaveServerActionProps {
  group: StoredRepo
  isOwner: boolean
  isDisabled: boolean
  onLeft: () => void
}

export function LeaveServerAction({ group, isOwner, isDisabled, onLeft }: LeaveServerActionProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const leave = () =>
    run(async () => {
      await hostApi.leaveGroup({ owner: group.owner, name: group.name })
      onLeft()
    })
  return (
    <ListGroup isPlain>
      <ConfirmAction
        label="Sair da rede"
        hint="Tira o servidor da sua lista"
        icon={faRightFromBracket}
        warning={`${group.owner}/${group.name} sai da lista. ${isOwner ? 'A rede continua no Radmin.' : 'Você também sai da rede do Radmin.'}`}
        confirmLabel="Sair"
        isDisabled={isDisabled || isBusy}
        onConfirm={() => void leave()}
      />
      <ErrorMessage message={errorMessage} />
    </ListGroup>
  )
}
