import { faCircleXmark, faSpinner, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import type { JoinState } from '../../../shared/contract'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { Group } from '../components/Group'
import { TransferBar } from '../components/TransferBar'
import { mineServer } from '../mine-server'

function describeJoinState({ phase, message }: JoinState) {
  if (phase === 'declined') return { label: 'Pedido recusado', icon: faCircleXmark, tone: 'tone-error' }
  if (phase === 'error') return { label: message ?? 'Erro no pedido', icon: faTriangleExclamation, tone: 'tone-error' }
  return { label: 'Aguardando aprovação', icon: faSpinner, tone: 'tone-accent' }
}

export function JoinPendingScreen({ state }: { state: JoinState }) {
  const view = describeJoinState(state)
  const isWaiting = state.phase === 'waiting'
  return (
    <main className="screen">
      <h1 className="title">{state.group?.name ?? 'Pedido'}</h1>
      <Group>
        <ActionRow label={view.label} icon={view.icon} iconTone={view.tone} isSpinning={isWaiting} />
      </Group>
      {isWaiting && <TransferBar />}
      <Button label={isWaiting ? 'Cancelar' : 'Voltar'} tone="secondary" onClick={() => void mineServer.cancelJoin()} />
    </main>
  )
}
