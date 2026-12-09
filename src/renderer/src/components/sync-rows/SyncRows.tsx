import { faXmark } from '@fortawesome/free-solid-svg-icons'
import type { SessionPhase, SyncStatus } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { formatMegabytes } from '../../format/format-bytes'
import { formatMoment } from '../../format/format-moment'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ActionRow } from '../action-row/ActionRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { describeSync } from '../status-card/describe-sync'
import { TransferRow } from '../transfer-bar/TransferRow'
import './sync-rows.css'

const SESSION_TRANSFER_PHASES: SessionPhase[] = ['downloading', 'saving']

interface SyncRowsProps {
  sync: SyncStatus
  sessionPhase: SessionPhase
}

export function SyncRows({ sync, sessionPhase }: SyncRowsProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const view = describeSync(sync)
  const isSyncTransfer = sync.phase === 'downloading' || sync.phase === 'uploading'
  const canCancel = isSyncTransfer || SESSION_TRANSFER_PHASES.includes(sessionPhase)
  return (
    <>
      <InfoRow label="Sincronização" value={view.label} valueTone={view.tone} />
      {view.note && <p className={`sync-rows-note tone-${view.tone}`}>{view.note}</p>}
      {isSyncTransfer && <TransferRow progress={sync.progress} />}
      {sync.lastUpload && <InfoRow label="Último envio" value={`${formatMoment(sync.lastUpload.at)} · ${sync.lastUpload.by}`} />}
      {sync.worldBytes !== undefined && <InfoRow label="Tamanho" value={`${formatMegabytes(sync.worldBytes)} MB`} />}
      {canCancel && <ActionRow label="Cancelar transferência" icon={faXmark} tone="danger" isBusy={isBusy} onClick={() => void run(() => hostApi.cancelTransfer())} />}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
