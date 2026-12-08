import type { TransferProgress } from '../../../shared/contract'
import { formatMegabytes } from '../format'

export function TransferBar({ progress }: { progress?: TransferProgress }) {
  const hasTotal = progress !== undefined && progress.totalBytes > 0
  const percent = hasTotal ? (progress.doneBytes / progress.totalBytes) * 100 : 0
  return (
    <div className="progress">
      <div className="progress-track">
        <div
          className={`progress-fill${hasTotal ? '' : ' progress-fill-indeterminate'}`}
          style={hasTotal ? { width: `${percent}%` } : undefined}
        />
      </div>
      {hasTotal && (
        <p className="caption">
          {formatMegabytes(progress.doneBytes)} de {formatMegabytes(progress.totalBytes)} MB
        </p>
      )}
    </div>
  )
}
