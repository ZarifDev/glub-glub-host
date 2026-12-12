import { faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import type { SessionStatus, SyncStatus } from '../../../../shared/contract'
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
  onPlay: () => void
  onStop: () => void
}

export function PlayButton({ status, syncPhase, isPlayBlocked, isActionBusy, onPlay, onStop }: PlayButtonProps) {
  const isBusy = isActionBusy || BUSY_PHASES.includes(status.phase)

  // Only whoever hosts can stop it, and the address is already listed below.
  if (status.phase === 'remote-host' && status.host?.radminIp) return null
  if (STOP_LABEL_PHASES.includes(status.phase)) {
    return <Button label="Parar" icon={faStop} variant="danger" isBusy={isBusy} isDisabled={!STOPPABLE_PHASES.includes(status.phase)} onClick={onStop} />
  }
  const transferLabel = TRANSFER_LABELS[syncPhase]
  if (transferLabel) return <Button label={transferLabel} icon={faPlay} variant="success" isBusy onClick={onPlay} />
  return <Button label="Abrir servidor" icon={faPlay} variant="success" isBusy={isBusy} isDisabled={isPlayBlocked} onClick={onPlay} />
}
