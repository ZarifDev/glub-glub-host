import { faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GitHubAccount, GroupInvite, JoinRequest, SessionPhase, UpdateState } from '../../../shared/contract'
import { AccountRow } from '../components/AccountRow'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { Checklist } from '../components/Checklist'
import { CopyRow } from '../components/CopyRow'
import { ErrorText } from '../components/ErrorText'
import { Group } from '../components/Group'
import { JoinRequests } from '../components/JoinRequests'
import { StatusCard } from '../components/StatusCard'
import { TransferBar } from '../components/TransferBar'
import { UpdateRow } from '../components/UpdateRow'
import { useAsyncAction } from '../hooks/use-async-action'
import { useChecks } from '../hooks/use-checks'
import { useSessionStatus } from '../hooks/use-session-status'
import { mineServer } from '../mine-server'

const STOPPABLE_PHASES: SessionPhase[] = ['downloading', 'starting', 'hosting']
const BUSY_PHASES: SessionPhase[] = ['checking', 'saving', 'stopping']
const PROGRESS_PHASES: SessionPhase[] = ['downloading', 'saving']
const HIDDEN_PASSWORD = '••••••'

interface MainScreenProps {
  account: GitHubAccount
  invite: GroupInvite
  joinRequests: JoinRequest[]
  update: UpdateState
  onLeftGroup: () => void
  onLoggedOut: () => void
}

export function MainScreen({ account, invite, joinRequests, update, onLeftGroup, onLoggedOut }: MainScreenProps) {
  const status = useSessionStatus()
  const checks = useChecks(status.phase)
  const { isBusy: isActionBusy, errorMessage, run } = useAsyncAction()
  const [isConfirmingLeave, setIsConfirmingLeave] = useState(false)

  const isStoppable = STOPPABLE_PHASES.includes(status.phase)
  const isBusy = BUSY_PHASES.includes(status.phase)
  const canLeave = !isStoppable && !isBusy

  const isOwner = account.login === invite.owner

  const togglePlay = () => run(() => (isStoppable ? mineServer.stop() : mineServer.play()))
  const leaveGroup = () =>
    run(async () => {
      await mineServer.leaveGroup()
      onLeftGroup()
    })

  const logout = () =>
    run(async () => {
      await mineServer.logout()
      onLoggedOut()
    })

  return (
    <main className="screen">
      <h1 className="title">MineServer</h1>
      <UpdateRow update={update} onInstall={() => run(() => mineServer.installUpdate())} />
      {isOwner && <JoinRequests requests={joinRequests} />}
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
      <AccountRow account={account} isDisabled={!canLeave || isActionBusy} onLogout={logout} />
      <ActionRow
        label={isConfirmingLeave ? 'Confirmar saída' : 'Sair do grupo'}
        isQuiet
        isDisabled={!canLeave}
        onClick={isConfirmingLeave ? leaveGroup : () => setIsConfirmingLeave(true)}
      />
    </main>
  )
}
