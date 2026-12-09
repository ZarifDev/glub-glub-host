import { faPen, faUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { Button } from '../button/Button'
import { CopyRow } from '../copy-row/CopyRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import { TextFieldRow } from '../text-field-row/TextFieldRow'

const HIDDEN_PASSWORD = '••••••'

interface RadminSectionProps {
  group: Group
  isOwner: boolean
  isEditBlocked: boolean
  onSaved: () => void
}

export function RadminSection({ group, isOwner, isEditBlocked, onSaved }: RadminSectionProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [network, setNetwork] = useState(group.radminNetwork)
  const [password, setPassword] = useState(group.radminPassword)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const startEditing = () => {
    setNetwork(group.radminNetwork)
    setPassword(group.radminPassword)
    setIsEditing(true)
  }
  const save = () =>
    run(async () => {
      await hostApi.updateRadmin(network.trim(), password)
      setIsEditing(false)
      onSaved()
    })

  if (isEditing) {
    return (
      <>
        <ListGroup title="Radmin">
          <TextFieldRow label="Rede" value={network} onChange={setNetwork} />
          <TextFieldRow label="Senha" value={password} isMonospaced onChange={setPassword} />
        </ListGroup>
        <ErrorMessage message={errorMessage} />
        <Button
          label="Salvar"
          isBusy={isBusy}
          isDisabled={network.trim() === '' || password === ''}
          onClick={() => void save()}
        />
        <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={() => setIsEditing(false)} />
      </>
    )
  }
  return (
    <ListGroup title="Radmin">
      <CopyRow label="Rede" value={group.radminNetwork} />
      <CopyRow label="Senha" value={group.radminPassword} shownValue={HIDDEN_PASSWORD} />
      <ListRow label="Abrir Radmin" trailingIcon={faUpRightFromSquare} onClick={() => void hostApi.openRadmin()} />
      {isOwner && (
        <ListRow label="Mudar rede" trailingIcon={faPen} isDisabled={isEditBlocked} onClick={startEditing} />
      )}
    </ListGroup>
  )
}
