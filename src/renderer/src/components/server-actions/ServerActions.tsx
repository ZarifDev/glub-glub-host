import { faBan, faNetworkWired, faStop } from '@fortawesome/free-solid-svg-icons'
import type { HostingMode, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { describeRemoteActivity, isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { Button } from '../button/Button'
import { describeLocalTransfer } from '../server-status/local-transfer'
import { ServerLaunchAction } from './ServerLaunchAction'
import './server-actions.css'

interface ServerActionsProps {
  status: SessionStatus
  sync: SyncStatus
  isPlayBlocked: boolean
  isPlayBusy: boolean
  isStopBusy: boolean
  isCancelBusy: boolean
  isSimulating: boolean
  onPlay: (mode: HostingMode) => void
  onStop: () => void
  onCancelTransfer: () => void
  canClose: boolean
  onClose: () => void
}

export function ServerActions({ status, sync, isPlayBlocked, isPlayBusy, isStopBusy, isCancelBusy, isSimulating, onPlay, onStop, onCancelTransfer, canClose, onClose }: ServerActionsProps) {
  const isLooking = isHostStatusPending(status)
  const isRemote = status.phase === 'remote-host' || (isLooking && status.lastKnownAvailability === 'open')
  const transfer = describeLocalTransfer(status, sync)
  const showsSessionActions = isRemote || isActivePhase(status.phase) || Boolean(transfer)

  const remoteActivity = describeRemoteActivity(status)
  const canCloseRemote = Boolean(status.host?.radminIp && status.host.acceptsClose)
  const isClosingRemote = isLooking ? status.lastKnownCloseAction === 'closing' : canCloseRemote &&
    (remoteActivity === 'stopping' || remoteActivity === 'transferring')
  const isClosing = status.phase === 'stopping' || (isRemote && isClosingRemote)
  const isPreparing = !status.isWaitingForPlayer && (status.phase === 'checking' || status.phase === 'starting')
  let stopLabel = 'Parar'
  if (status.isBackingUp) stopLabel = 'Fazendo backup'
  else if (status.phase === 'stopping') stopLabel = status.message ?? 'Parando'
  else if (isClosing) stopLabel = 'Parando'
  else if (isPreparing) stopLabel = 'Cancelar abertura'
  const canStop = isRemote ? canClose && canCloseRemote && !isLooking && !isPlayBusy : ['checking', 'starting', 'hosting'].includes(status.phase)
  const canOpenLauncher = !isSimulating && !isLooking && !transfer && !isClosing &&
    (status.phase === 'hosting' || Boolean(status.isWaitingForPlayer) || (isRemote && remoteActivity === 'open'))
  const isPlayDisabled = isLooking || isPlayBusy || isPlayBlocked
  const start = showsSessionActions ? undefined : { isDisabled: isPlayDisabled, onClick: () => onPlay('server') }
  const sessionAction = transfer
    ? { label: transfer.cancelLabel, icon: faBan, isBusy: isCancelBusy, onClick: onCancelTransfer }
    : { label: stopLabel, icon: faStop, isDisabled: !canStop, isBusy: isStopBusy || isClosing, onClick: isRemote ? onClose : onStop }
  const lanAction = { label: 'Abrir LAN', icon: faNetworkWired, isDisabled: isPlayDisabled, onClick: () => onPlay('lan') }

  return (
    <div className="server-actions">
      <ServerLaunchAction canOpen={canOpenLauncher} start={start} hiddenGame={status.isGameHidden ? status.repo : undefined} />
      <Button size="prominent" variant={showsSessionActions ? 'danger-secondary' : 'success-secondary'} {...(showsSessionActions ? sessionAction : lanAction)} />
    </div>
  )
}
