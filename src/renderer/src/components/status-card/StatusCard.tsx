import type { SessionPhase, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { CopyRow } from '../copy-row/CopyRow'
import { IconBadge } from '../icon-badge/IconBadge'
import { ListGroup } from '../list-group/ListGroup'
import { RecoveryRow } from '../recovery-row/RecoveryRow'
import { SyncRows } from '../sync-rows/SyncRows'
import { TransferRow } from '../transfer-bar/TransferRow'
import { describeSession } from './describe-session'
import './status-card.css'

const TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']

interface StatusCardProps {
  status: SessionStatus
  sync: SyncStatus
  onRetry: () => void
}

export function StatusCard({ status, sync, onRetry }: StatusCardProps) {
  const view = describeSession(status)
  return (
    <ListGroup>
      <div className="status-card-header">
        <IconBadge icon={view.icon} tone={view.tone} isSpinning={view.isSpinning} />
        <div className="status-card-text">
          <h2 className="status-card-title">{view.title}</h2>
          {view.detail && <p className="status-card-detail">{view.detail}</p>}
        </div>
      </div>
      {TRANSFER_PHASES.includes(status.phase) && <TransferRow progress={status.progress} />}
      {view.address && <CopyRow label="Copiar endereço" value={view.address} />}
      {status.recovery && <RecoveryRow recovery={status.recovery} onRetry={onRetry} />}
      <SyncRows sync={sync} sessionPhase={status.phase} />
    </ListGroup>
  )
}
