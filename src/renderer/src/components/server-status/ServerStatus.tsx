import type { ReactNode } from 'react'
import type { SessionPhase, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { IconBadge } from '../icon-badge/IconBadge'
import { formatTransferred } from '../../format/format-bytes'
import { ProgressRing } from '../progress-ring/ProgressRing'
import { describeSession } from './describe-session'
import './server-status.css'

const SESSION_TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']
const SYNC_TRANSFER_PHASES: SyncStatus['phase'][] = ['downloading', 'uploading']

interface ServerStatusProps {
  status: SessionStatus
  sync: SyncStatus
  children: ReactNode
}

export function ServerStatus({ status, sync, children }: ServerStatusProps) {
  const view = describeSession(status)
  const isSessionTransfer = SESSION_TRANSFER_PHASES.includes(status.phase)
  const isTransfer = isSessionTransfer || SYNC_TRANSFER_PHASES.includes(sync.phase)
  const progress = isSessionTransfer ? status.progress : sync.progress
  const hasTotal = isTransfer && progress !== undefined && progress.totalBytes > 0
  const fraction = hasTotal ? progress.doneBytes / progress.totalBytes : undefined
  const detail = view.detail ?? (hasTotal ? formatTransferred(progress.doneBytes, progress.totalBytes) : undefined)
  return (
    <section className="server-status-columns">
      <div className="server-status-state">
        <ProgressRing isActive={isTransfer} fraction={fraction}>
          <IconBadge icon={view.icon} tone={view.tone} size="state" isSpinning={view.isSpinning} />
        </ProgressRing>
        <h2 className="server-status-title">{view.title}</h2>
        <div className="server-status-activity">
          {detail && (
            <p className="server-status-detail" title={detail}>
              {detail}
            </p>
          )}
        </div>
      </div>
      <div className="server-status-fields">{children}</div>
    </section>
  )
}
