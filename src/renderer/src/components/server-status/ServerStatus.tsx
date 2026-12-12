import type { ReactNode } from 'react'
import type { SessionPhase, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { IconBadge } from '../icon-badge/IconBadge'
import { TransferBar } from '../transfer-bar/TransferBar'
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
  return (
    <section className="server-status-columns">
      <div className="server-status-state">
        <IconBadge icon={view.icon} tone={view.tone} size="state" isSpinning={view.isSpinning} />
        <h2 className="server-status-title">{view.title}</h2>
        <div className="server-status-activity">
          {view.detail && (
            <p className="server-status-detail" title={view.detail}>
              {view.detail}
            </p>
          )}
          {isTransfer && <TransferBar progress={isSessionTransfer ? status.progress : sync.progress} />}
        </div>
      </div>
      <div className="server-status-fields">{children}</div>
    </section>
  )
}
