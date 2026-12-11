import { faPen, faRightToBracket } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Button } from '../../components/button/Button'
import { CopyRow } from '../../components/copy-row/CopyRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { Screen } from '../../components/screen/Screen'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { useAsyncAction } from '../../hooks/use-async-action'

import './radmin-screen.css'

const HIDDEN_PASSWORD = '••••••'

interface RadminScreenProps {
  group: Group
  isOwner: boolean
  isEditBlocked: boolean
  onSaved: () => void
  onBack: () => void
}

export function RadminScreen({ group, isOwner, isEditBlocked, onSaved, onBack }: RadminScreenProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [network, setNetwork] = useState(group.radminNetwork)
  const [password, setPassword] = useState(group.radminPassword)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const [isJoined, setIsJoined] = useState(false)
  const join = () =>
    run(async () => {
      setIsJoined(false)
      await hostApi.joinRadmin()
      setIsJoined(true)
    })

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
      <Screen
        title="Mudar rede"
        onBack={() => setIsEditing(false)}
        onSubmit={() => void save()}
        footer={
          <>
            <ErrorMessage message={errorMessage} />
            <Button label="Salvar" isSubmit isBusy={isBusy} isDisabled={network.trim() === '' || password === ''} />
            <Button label="Cancelar" variant="secondary" isDisabled={isBusy} onClick={() => setIsEditing(false)} />
          </>
        }
      >
        <ListGroup title={network.trim() !== group.radminNetwork && group.radminNetwork ? 'A rede antiga é excluída' : undefined} hasFields>
          <TextFieldRow label="Rede" value={network} onChange={setNetwork} />
          <TextFieldRow label="Senha" value={password} isMonospaced onChange={setPassword} />
        </ListGroup>
      </Screen>
    )
  }
  return (
    <Screen title="Radmin" onBack={onBack}>
      <ListGroup title="Copiar">
        <CopyRow label="Rede" value={group.radminNetwork} />
        <CopyRow label="Senha" value={group.radminPassword} shownValue={HIDDEN_PASSWORD} />
      </ListGroup>
      <ListGroup>
        <ActionRow
          label={isBusy ? 'Configurando o Radmin' : 'Entrar na rede'}
          detail={isJoined ? 'Conectado' : undefined}
          icon={faRightToBracket}
          isDisabled={isBusy || group.radminNetwork === ''}
          onClick={() => void join()}
        />
        {isOwner && <ActionRow label="Mudar rede" icon={faPen} isDisabled={isEditBlocked} onClick={startEditing} />}
      </ListGroup>
      <p className="radmin-hint">
        A rede fica no <RadminLink />.
      </p>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
