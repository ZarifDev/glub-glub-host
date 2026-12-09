import type { SessionStatus } from '../../../../shared/contract'
import { CopyRow } from '../copy-row/CopyRow'
import { RecoveryRow } from '../recovery-row/RecoveryRow'
import { StatePanel } from '../state-panel/StatePanel'
import { describeSession } from './describe-session'

interface StatusCardProps {
  status: SessionStatus
  onRetry: () => void
}

export function StatusCard({ status, onRetry }: StatusCardProps) {
  const view = describeSession(status)
  return (
    <StatePanel icon={view.icon} tone={view.tone} title={view.title} detail={view.detail} isSpinning={view.isSpinning}>
      {view.address && <CopyRow label="Copiar endereço" value={view.address} />}
      {status.recovery && <RecoveryRow recovery={status.recovery} onRetry={onRetry} />}
    </StatePanel>
  )
}
