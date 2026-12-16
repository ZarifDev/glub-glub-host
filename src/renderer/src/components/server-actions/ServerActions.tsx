import { faBan, faBox, faChevronDown, faNetworkWired, faPowerOff, faStop } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { HostingMode, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { describeRemoteActivity, isActivePhase, isHostStatusPending } from '../../../../shared/session-phases'
import { Button } from '../button/Button'
import { describeLocalTransfer } from '../server-status/local-transfer'
import './server-actions.css'

interface ServerActionsProps {
  status: SessionStatus
  sync: SyncStatus
  isPlayBlocked: boolean
  isPlayBusy: boolean
  isStopBusy: boolean
  isCancelBusy: boolean
  onPlay: (mode: HostingMode) => void
  onStop: () => void
  onCancelTransfer: () => void
  canClose: boolean
  onClose: () => void
}

export function ServerActions({ status, sync, isPlayBlocked, isPlayBusy, isStopBusy, isCancelBusy, onPlay, onStop, onCancelTransfer, canClose, onClose }: ServerActionsProps) {
  const isLooking = isHostStatusPending(status)
  const isRemote = status.phase === 'remote-host' || (isLooking && status.lastKnownAvailability === 'open')
  const transfer = describeLocalTransfer(status, sync)
  const showsSessionActions = isRemote || isActivePhase(status.phase) || Boolean(transfer)

  if (!showsSessionActions) {
    const isDisabled = isLooking || isPlayBusy || isPlayBlocked
    return (
      <div className="server-actions motion-reveal" key="start">
        <Button size="prominent" label="Ligar Servidor" icon={faPowerOff} variant="success" isDisabled={isDisabled} onClick={() => onPlay('server')} />
        <Button size="prominent" label="Abrir LAN" icon={faNetworkWired} variant="success-secondary" isDisabled={isDisabled} onClick={() => onPlay('lan')} />
      </div>
    )
  }

  const remoteActivity = describeRemoteActivity(status)
  const canCloseRemote = Boolean(status.host?.radminIp && status.host.acceptsClose)
  const isClosingRemote = isLooking ? status.lastKnownCloseAction === 'closing' : canCloseRemote &&
    (remoteActivity === 'stopping' || remoteActivity === 'transferring')
  const isClosing = status.phase === 'stopping' || (isRemote && isClosingRemote)
  const isPreparing = status.phase === 'checking' || status.phase === 'starting'
  let stopLabel = 'Parar'
  if (status.isBackingUp) stopLabel = 'Fazendo backup'
  else if (isClosing) stopLabel = 'Parando'
  else if (isPreparing) stopLabel = 'Cancelar abertura'
  const canStop = isRemote ? canClose && canCloseRemote && !isLooking && !isPlayBusy : ['checking', 'starting', 'hosting'].includes(status.phase)

  return (
    <div className="server-actions">
      <div className="server-actions-launcher" title="Abertura pelo launcher ainda indisponível">
        <Button size="prominent" label="Abrir no launcher" icon={faBox} isDisabled />
        <span aria-hidden="true"><FontAwesomeIcon icon={faChevronDown} /></span>
      </div>
      {transfer ? (
        <Button size="prominent" label={transfer.cancelLabel} icon={faBan} variant="danger-secondary" isBusy={isCancelBusy} onClick={onCancelTransfer} />
      ) : (
        <Button size="prominent" label={stopLabel} icon={faStop} variant="danger-secondary" isDisabled={!canStop} isBusy={isStopBusy || isClosing} onClick={isRemote ? onClose : onStop} />
      )}
    </div>
  )
}
