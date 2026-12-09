import { faCopy, faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import type { SessionStatus } from '../../../../shared/contract'
import { useCopy } from '../../hooks/use-copy'
import { Button } from '../button/Button'

const STOPPABLE_PHASES: SessionStatus['phase'][] = ['downloading', 'starting', 'hosting']
const BUSY_PHASES: SessionStatus['phase'][] = ['checking', 'saving', 'stopping']
const STOP_LABEL_PHASES: SessionStatus['phase'][] = [...STOPPABLE_PHASES, 'saving', 'stopping']

interface PlayButtonProps {
  status: SessionStatus
  isPlayBlocked: boolean
  isActionBusy: boolean
  onPlay: () => void
  onStop: () => void
}

export function PlayButton({ status, isPlayBlocked, isActionBusy, onPlay, onStop }: PlayButtonProps) {
  const { isCopied, copy } = useCopy()
  const isBusy = isActionBusy || BUSY_PHASES.includes(status.phase)

  if (status.phase === 'remote-host' && status.host?.radminIp) {
    const address = status.host.radminIp
    return <Button label={isCopied ? 'Copiado' : 'Copiar endereço'} icon={faCopy} onClick={() => void copy(address)} />
  }
  if (STOP_LABEL_PHASES.includes(status.phase)) {
    return <Button label="Parar" icon={faStop} variant="danger" isBusy={isBusy} isDisabled={!STOPPABLE_PHASES.includes(status.phase)} onClick={onStop} />
  }
  return <Button label="Jogar" icon={faPlay} isBusy={isBusy} isDisabled={isPlayBlocked} onClick={onPlay} />
}
