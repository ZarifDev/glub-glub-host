import { faPen, faTrash, faTrashCan } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { Button } from '../button/Button'
import { ConfirmRow } from '../confirm-row/ConfirmRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import { TextFieldRow } from '../text-field-row/TextFieldRow'

const GITHUB_URL = 'https://github.com'

interface ManageGroupSectionProps {
  group: Group
  isBlocked: boolean
  onChanged: () => void
}

export function ManageGroupSection({ group, isBlocked, onChanged }: ManageGroupSectionProps) {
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
  const deleteWorld = () => run(() => hostApi.deleteWorld())
  // The app token cannot delete repositories, so the owner finishes on GitHub's settings page.
  const deleteGroup = () =>
    run(async () => {
      await hostApi.openExternal(`${GITHUB_URL}/${group.owner}/${group.name}/settings`)
      await hostApi.leaveGroup()
      onChanged()
    })

  if (isRenaming) {
    return (
      <>
        <ListGroup title="Renomear">
          <TextFieldRow label="Nome" value={name} onChange={setName} />
        </ListGroup>
        <ErrorMessage message={errorMessage} />
        <Button label="Salvar" isBusy={isBusy} isDisabled={name.trim() === ''} onClick={() => void rename()} />
        <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={() => setIsRenaming(false)} />
      </>
    )
  }
  const isDisabled = isBlocked || isBusy
  return (
    <>
      <ListGroup title="Gerenciar">
        <ListRow label="Renomear" icon={faPen} isDisabled={isDisabled} onClick={startRenaming} />
        <ConfirmRow
          label="Apagar mundo"
          confirmLabel="Apagar? Fica um backup"
          icon={faTrash}
          isDisabled={isDisabled}
          onConfirm={() => void deleteWorld()}
        />
        <ConfirmRow
          label="Excluir grupo"
          confirmLabel="Excluir e abrir o GitHub"
          icon={faTrashCan}
          isDisabled={isDisabled}
          onConfirm={() => void deleteGroup()}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
