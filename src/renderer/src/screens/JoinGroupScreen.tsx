import { faChevronLeft } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { ErrorText } from '../components/ErrorText'
import { FieldRow } from '../components/FieldRow'
import { Group } from '../components/Group'
import { useAsyncAction } from '../hooks/use-async-action'
import { mineServer } from '../mine-server'

interface JoinGroupScreenProps {
  onBack: () => void
  onJoined: () => void
}

export function JoinGroupScreen({ onBack, onJoined }: JoinGroupScreenProps) {
  const [inviteCode, setInviteCode] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()

  const join = () =>
    run(async () => {
      await mineServer.joinGroup(inviteCode.trim())
      onJoined()
    })

  return (
    <main className="screen">
      <h1 className="title">Entrar</h1>
      <Group>
        <FieldRow label="Convite" value={inviteCode} placeholder="Cole o código" onChange={setInviteCode} />
      </Group>
      <Button label={isBusy ? 'Verificando' : 'Entrar'} isDisabled={inviteCode.trim() === '' || isBusy} onClick={join} />
      <ErrorText message={errorMessage} />
      <Group>
        <ActionRow label="Voltar" icon={faChevronLeft} onClick={onBack} />
      </Group>
    </main>
  )
}
