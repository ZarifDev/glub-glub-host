import { faSquare, faSquareCheck } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { ErrorText } from '../components/ErrorText'
import { FieldRow } from '../components/FieldRow'
import { Group } from '../components/Group'
import { useAsyncAction } from '../hooks/use-async-action'
import { mineServer, openExternalLink } from '../mine-server'

const MINECRAFT_EULA_URL = 'https://aka.ms/MinecraftEULA'

export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const [playerName, setPlayerName] = useState('')
  const [hasAcceptedEula, setHasAcceptedEula] = useState(false)
  const { isBusy, errorMessage, run } = useAsyncAction()

  const canContinue = playerName.trim() !== '' && hasAcceptedEula
  const save = () =>
    run(async () => {
      await mineServer.saveProfile({ playerName: playerName.trim(), hasAcceptedEula })
      onDone()
    })

  return (
    <main className="screen">
      <h1 className="title">Bem-vindo</h1>
      <Group>
        <FieldRow label="Nick" value={playerName} placeholder="Seu nome no Minecraft" onChange={setPlayerName} />
      </Group>
      <Group title="Minecraft EULA">
        <ActionRow
          label="Li e aceito o EULA"
          icon={hasAcceptedEula ? faSquareCheck : faSquare}
          iconTone={hasAcceptedEula ? 'tone-accent' : undefined}
          onClick={() => setHasAcceptedEula(!hasAcceptedEula)}
        />
        <ActionRow label="Ler o EULA" onClick={() => openExternalLink(MINECRAFT_EULA_URL)} />
      </Group>
      <Button label="Continuar" isDisabled={!canContinue || isBusy} onClick={save} />
      <ErrorText message={errorMessage} />
    </main>
  )
}
