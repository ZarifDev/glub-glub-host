import { faArrowsRotate, faXmark } from '@fortawesome/free-solid-svg-icons'
import type { SessionPhase } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { formatMegabytes } from '../../format/format-bytes'
import { formatMoment } from '../../format/format-moment'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSyncStatus } from '../../hooks/use-sync-status'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'
import { TransferBar } from '../transfer-bar/TransferBar'
import { describeSync } from './describe-sync'

const SESSION_TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']

export function SyncSection({ sessionPhase }: { sessionPhase: SessionPhase }) {
  const status = useSyncStatus()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const view = describeSync(status)
  const isSyncTransfer = status.phase === 'downloading' || status.phase === 'uploading'
  const canCancel = isSyncTransfer || SESSION_TRANSFER_PHASES.includes(sessionPhase)
  return (
    <>
      <ListGroup title="Sincronização">
        <ListRow label={view.label} value={view.detail} icon={faArrowsRotate} iconTone={view.tone} />
        {isSyncTransfer && <TransferBar progress={status.progress} />}
        {status.lastUpload && (
          <ListRow label="Último envio" value={`${formatMoment(status.lastUpload.at)} · ${status.lastUpload.by}`} />
        )}
        {status.worldBytes !== undefined && <ListRow label="Tamanho" value={`${formatMegabytes(status.worldBytes)} MB`} />}
        {canCancel && (
          <ListRow label="Cancelar transferência" icon={faXmark} iconTone="danger" isBusy={isBusy} onClick={() => void run(() => hostApi.cancelTransfer())} />
        )}
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
