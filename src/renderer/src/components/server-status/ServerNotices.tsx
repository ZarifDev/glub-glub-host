import type { SessionStatus, SyncStatus } from '../../../../shared/contract'
import { CopyRow } from '../copy-row/CopyRow'
import { RecoveryRow } from '../recovery-row/RecoveryRow'
import { SyncRows } from '../sync-rows/SyncRows'
import { describeSession } from './describe-session'
import './server-status.css'

interface ServerNoticesProps {
  status: SessionStatus
  sync: SyncStatus
  onRetry: () => void
  onCopyAddress: () => void
}

export function ServerNotices({ status, sync, onRetry, onCopyAddress }: ServerNoticesProps) {
  const address = status.isLookingForHost ? status.lastKnownAddress : describeSession(status).address
  return (
    <div className="server-notices">
      {address && <CopyRow label="Copiar endereço" value={address} isDisabled={status.isLookingForHost} onCopy={onCopyAddress} />}
      {status.recovery && <RecoveryRow recovery={status.recovery} isDisabled={status.isLookingForHost} onRetry={onRetry} />}
      <SyncRows sync={sync} sessionPhase={status.phase} />
    </div>
  )
}
