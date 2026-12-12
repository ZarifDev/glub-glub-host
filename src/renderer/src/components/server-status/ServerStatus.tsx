import type { SessionPhase, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { formatTransferred } from '../../format/format-bytes'
import { describeSession } from './describe-session'
import './server-status.css'

const SESSION_TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']
const SYNC_TRANSFER_PHASES: SyncStatus['phase'][] = ['downloading', 'uploading']

interface ServerStatusProps {
  status: SessionStatus
  sync: SyncStatus
}

/** What the server is doing, in one small line. */
export function ServerStatus({ status, sync }: ServerStatusProps) {
  const view = describeSession(status)
  const isSessionTransfer = SESSION_TRANSFER_PHASES.includes(status.phase)
  const isTransfer = isSessionTransfer || SYNC_TRANSFER_PHASES.includes(sync.phase)
  const progress = isSessionTransfer ? status.progress : sync.progress
  const transferred = isTransfer && progress && progress.totalBytes > 0 ? formatTransferred(progress.doneBytes, progress.totalBytes) : undefined
  const text = [view.title, view.detail ?? transferred].filter(Boolean).join(' · ')
  return (
    <p className={`server-status tone-${view.tone}`} role="status" title={text}>
      {text}
    </p>
  )
}
