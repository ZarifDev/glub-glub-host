import { faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GroupInvite, SessionPhase } from '../../../shared/contract'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { Checklist } from '../components/Checklist'
import { CopyRow } from '../components/CopyRow'
import { ErrorText } from '../components/ErrorText'
import { Group } from '../components/Group'
import { StatusCard } from '../components/StatusCard'
import { TransferBar } from '../components/TransferBar'
import { useAsyncAction } from '../hooks/use-async-action'
import { useChecks } from '../hooks/use-checks'
import { useSessionStatus } from '../hooks/use-session-status'
import { mineServer } from '../mine-server'

const STOPPABLE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting']
const BUSY_PHASES: SessionPhase[] = ['checking', 'saving', 'stopping']
const PROGRESS_PHASES: SessionPhase[] = ['downloading', 'saving']
const HIDDEN_PASSWORD = '••••••'

interface MainScreenProps {
  invite: GroupInvite
  onLeftGroup: () => void
}

export function MainScreen({ invite, onLeftGroup }: MainScreenProps) {
  const status = useSessionStatus()
  const checks = useChecks(status.phase)
  const { errorMessage, run } = useAsyncAction()
  const [isConfirmingLeave, setIsConfirmingLeave] = useState(false)

  const isStoppable = STOPPABLE_PHASES.includes(status.phase)
  const isBusy = BUSY_PHASES.includes(status.phase)
  const canLeave = !isStoppable && !isBusy

  const togglePlay = () => run(() => (isStoppable ? mineServer.stop() : mineServer.play()))
  const leaveGroup = () =>
    run(async () => {
      await mineServer.leaveGroup()
      onLeftGroup()
    })

  return (
    <main className="screen">
      <h1 className="title">MineServer</h1>
      <StatusCard status={status} />
      {PROGRESS_PHASES.includes(status.phase) && <TransferBar progress={status.progress} />}
      <Button
        label={isStoppable ? 'Parar' : 'Jogar'}
        icon={isStoppable ? faStop : faPlay}
        tone={isStoppable ? 'danger' : 'primary'}
        isDisabled={isBusy}
        onClick={togglePlay}
      />
      <ErrorText message={errorMessage} />
      <Checklist checks={checks} />
      <Group title="Rede Radmin">
        <CopyRow label="Rede" value={invite.radminNetwork} />
        <CopyRow label="Senha" value={invite.radminPassword} shownValue={HIDDEN_PASSWORD} />
      </Group>
      <ActionRow
        label={isConfirmingLeave ? 'Confirmar saída' : 'Sair do grupo'}
        isQuiet
        isDisabled={!canLeave}
        onClick={isConfirmingLeave ? leaveGroup : () => setIsConfirmingLeave(true)}
      />
    </main>
  )
}
