import type { SessionStatus, SyncStatus } from '../../../../shared/contract'
import { isHostStatusPending } from '../../../../shared/session-phases'
import { CopyRow } from '../copy-row/CopyRow'
import { describeSession } from './describe-session'
import { describeSyncNotice } from './describe-sync-notice'
import './server-status.css'

interface ServerNoticesProps {
  status: SessionStatus
  sync: SyncStatus
  onCopyAddress: () => void
}

export function ServerNotices({ status, sync, onCopyAddress }: ServerNoticesProps) {
  const isPending = isHostStatusPending(status)
  const address = isPending ? status.lastKnownAddress : describeSession(status).address
  const syncNotice = status.phase === 'idle' && !sync.isRefreshing ? describeSyncNotice(sync) : undefined
  return (
    <div className="server-notices">
      {syncNotice && <p className="server-sync-notice motion-reveal">{syncNotice}</p>}
      {address && <CopyRow label="Copiar endereço" hint="Endereço para entrar pelo Multijogador" value={address} isDisabled={isPending} onCopy={onCopyAddress} />}
    </div>
  )
}
