import { faNetworkWired, faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import type { HostingMode, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { describeRemoteActivity, isHostStatusPending } from '../../../../shared/session-phases'
import { ActionPair } from '../action-pair/ActionPair'
import { Button } from '../button/Button'

const STOPPABLE_PHASES: SessionStatus['phase'][] = ['downloading', 'starting', 'hosting']
const BUSY_PHASES: SessionStatus['phase'][] = ['checking', 'saving', 'stopping']
const STOP_LABEL_PHASES: SessionStatus['phase'][] = [...STOPPABLE_PHASES, 'saving', 'stopping']

const TRANSFER_LABELS: Partial<Record<SyncStatus['phase'], string>> = { downloading: 'Baixando', uploading: 'Enviando o mundo' }

interface PlayButtonProps {
  status: SessionStatus
  syncPhase: SyncStatus['phase']
  isPlayBlocked: boolean
  isActionBusy: boolean
  onPlay: (mode?: HostingMode) => void
  onStop: () => void
  /** For the owner and operators while someone else hosts. */
  canClose: boolean
  onClose: () => void
}

export function PlayButton({ status, syncPhase, isPlayBlocked, isActionBusy, onPlay, onStop, canClose, onClose }: PlayButtonProps) {
  const isBusy = isActionBusy || BUSY_PHASES.includes(status.phase)
  const isLooking = isHostStatusPending(status)
  const remoteHost = status.phase === 'remote-host' && status.host?.radminIp ? status.host : undefined
  const remoteActivity = remoteHost && describeRemoteActivity(status)
  const closeAction = isLooking
    ? status.lastKnownCloseAction
    : remoteHost?.acceptsClose && (remoteActivity === 'stopping' || remoteActivity === 'transferring' ? 'closing' : 'close')

  if (isLooking ? status.lastKnownAvailability !== 'closed' : remoteHost) {
    if (!canClose || !closeAction) return null
    return <Button label={closeAction === 'closing' ? 'Fechando' : 'Fechar servidor'} icon={faStop} variant="danger" isBusy={isActionBusy || closeAction === 'closing'} isDisabled={isLooking} onClick={onClose} />
  }
  if (STOP_LABEL_PHASES.includes(status.phase)) {
    return <Button label="Parar" icon={faStop} variant="danger" isBusy={isBusy} isDisabled={!STOPPABLE_PHASES.includes(status.phase)} onClick={onStop} />
  }
  const transferLabel = TRANSFER_LABELS[syncPhase]
  if (transferLabel) return <Button label={transferLabel} icon={faPlay} variant="success" isBusy />
  return (
    <ActionPair
      tone="success"
      isDisabled={isBusy || isPlayBlocked || isLooking}
      primary={{ label: 'Abrir servidor', icon: faPlay, hint: 'Servidor à parte (mais pesado): você pode sair do jogo que ele segue aberto', onClick: () => onPlay('server') }}
      secondary={{ label: 'Abrir LAN', icon: faNetworkWired, hint: 'Abre o seu mundo (mais leve): se você sair, todos são desconectados', onClick: () => onPlay('lan') }}
    />
  )
}
