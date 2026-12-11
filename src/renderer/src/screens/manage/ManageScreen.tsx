import { faLockOpen, faPen, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { repoUrl } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Button } from '../../components/button/Button'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { useAsyncAction } from '../../hooks/use-async-action'

interface ManageScreenProps {
  group: Group
  isBlocked: boolean
  onChanged: () => void
  onBack: () => void
}

export function ManageScreen({ group, isBlocked, onChanged, onBack }: ManageScreenProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [name, setName] = useState(group.name)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const startRenaming = () => {
    setName(group.name)
    setIsRenaming(true)
  }
  const rename = () =>
    run(async () => {
      await hostApi.renameGroup(name.trim())
      setIsRenaming(false)
      onChanged()
    })
  const releaseServer = () => run(() => hostApi.forceReleaseLock())
  // The app token cannot delete repositories, so the owner finishes on GitHub's settings page.
  const deleteGroup = () =>
    run(async () => {
      await hostApi.leaveGroup()
      await hostApi.openExternal(`${repoUrl(group)}/settings`)
      onChanged()
    })

  if (isRenaming) {
    return (
      <Screen
        title="Renomear"
        onBack={() => setIsRenaming(false)}
        onSubmit={() => name.trim() !== '' && void rename()}
        footer={
          <>
            <ErrorMessage message={errorMessage} />
            <Button label="Salvar" isSubmit isBusy={isBusy} isDisabled={name.trim() === ''} />
            <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={() => setIsRenaming(false)} />
          </>
        }
      >
        <ListGroup hasFields>
          <TextFieldRow label="Nome" value={name} onChange={setName} />
        </ListGroup>
      </Screen>
    )
  }
  const isDisabled = isBlocked || isBusy
  return (
    <Screen title="Gerenciar" onBack={onBack}>
      <ListGroup>
        <ActionRow label="Renomear grupo" icon={faPen} isDisabled={isDisabled} onClick={startRenaming} />
      </ListGroup>
      <ListGroup title="Risco">
        <ConfirmAction
          label="Liberar servidor ocupado"
          icon={faLockOpen}
          iconTone="warning"
          warning="Use só se ninguém está jogando. O mundo que não foi enviado vira backup."
          confirmLabel="Liberar servidor"
          isDisabled={isDisabled}
          onConfirm={() => void releaseServer()}
        />
        <ConfirmAction
          label="Excluir grupo"
          icon={faTrashCan}
          warning="O grupo e a rede do Radmin somem para todos. Termine no GitHub."
          confirmLabel="Excluir grupo"
          isDisabled={isDisabled}
          onConfirm={() => void deleteGroup()}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
