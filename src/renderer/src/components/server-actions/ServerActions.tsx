import { faBan, faStop } from '@fortawesome/free-solid-svg-icons'
import type { HostingMode, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { describeRemoteActivity, isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { Button } from '../button/Button'
import { RECOVERY_ICONS, RECOVERY_LABELS, type OfferedRecovery } from '../recovery-row/recovery-actions'
import { describeLocalTransfer } from '../server-status/local-transfer'
import { OPEN_LAN } from './opening-actions'
import { ServerLaunchAction } from './ServerLaunchAction'
import './server-actions.css'

const STOP_LABEL = 'Parar'

interface ServerActionsProps {
  status: SessionStatus
  sync: SyncStatus
  isPlayBlocked: boolean
  /** What has to be settled before any server opens. */
  requiredRecovery?: OfferedRecovery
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

export function ServerActions({ status, sync, isPlayBlocked, requiredRecovery, isPlayBusy, isStopBusy, isCancelBusy, isSimulating, onPlay, onStop, onCancelTransfer, canClose, onClose }: ServerActionsProps) {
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
  let stopLabel = STOP_LABEL
  if (status.isBackingUp) stopLabel = 'Fazendo backup'
  else if (status.phase === 'stopping') stopLabel = status.message ?? 'Parando'
  else if (isClosing) stopLabel = 'Parando'
  else if (isPreparing) stopLabel = 'Cancelar abertura'
  const canStop = isRemote ? canClose && canCloseRemote && !isLooking && !isPlayBusy : ['checking', 'starting', 'hosting'].includes(status.phase)
  const canOpenLauncher = !isSimulating && !isLooking && !transfer && !isClosing &&
    (status.phase === 'hosting' || Boolean(status.isWaitingForPlayer) || (isRemote && remoteActivity === 'open'))
  const recovery = showsSessionActions ? undefined : requiredRecovery
  const isPlayDisabled = Boolean(recovery) || isLooking || isPlayBusy || isPlayBlocked
  const start = showsSessionActions ? undefined : { isDisabled: isPlayDisabled, onClick: () => onPlay('server') }
  const sessionAction = transfer
    ? { label: transfer.cancelLabel, icon: faBan, isBusy: isCancelBusy, onClick: onCancelTransfer }
    : { label: stopLabel, hint: stopLabel === STOP_LABEL ? 'Fecha o servidor e envia o mundo' : undefined, icon: faStop, isDisabled: !canStop, isBusy: isStopBusy || isClosing, onClick: isRemote ? onClose : onStop }
  const lanAction = { label: OPEN_LAN.label, hint: OPEN_LAN.hint, icon: OPEN_LAN.icon, isDisabled: isPlayDisabled, onClick: () => onPlay('lan') }

  return (
    <div className="server-actions">
      {recovery ? (
        <Button size="prominent" label={RECOVERY_LABELS[recovery.action]} icon={RECOVERY_ICONS[recovery.action]} isBusy={recovery.isBusy} onClick={recovery.onClick} />
      ) : (
        <ServerLaunchAction canOpen={canOpenLauncher} start={start} hiddenGame={status.isGameHidden ? status.repo : undefined} />
      )}
      <Button size="prominent" variant={showsSessionActions ? 'danger-secondary' : recovery ? 'neutral-secondary' : OPEN_LAN.variant} {...(showsSessionActions ? sessionAction : lanAction)} />
    </div>
  )
}
