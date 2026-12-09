import type { TransferProgress } from '../../../../shared/contract'
import { formatTransferred } from '../../format/format-bytes'
import { formatRemaining } from '../../format/format-remaining'
import { formatSpeed } from '../../format/format-speed'
import { useTransferSpeed } from '../../hooks/use-transfer-speed'
import './transfer-bar.css'

export function TransferBar({ progress }: { progress?: TransferProgress }) {
  const speed = useTransferSpeed(progress)
  const hasTotal = progress !== undefined && progress.totalBytes > 0
  const fraction = hasTotal ? progress.doneBytes / progress.totalBytes : 0
  return (
    <div className="transfer-bar">
      <div className="transfer-bar-track">
        <div
          className="transfer-bar-fill"
          data-indeterminate={!hasTotal || undefined}
          style={hasTotal ? { width: `${fraction * 100}%` } : undefined}
        />
      </div>
      {hasTotal && (
        <p className="transfer-bar-caption">
          <span>{formatTransferred(progress.doneBytes, progress.totalBytes)}</span>
          {speed !== undefined && speed > 0 && (
            <span>
              {formatSpeed(speed)} · {formatRemaining((progress.totalBytes - progress.doneBytes) / speed)}
            </span>
          )}
        </p>
      )}
    </div>
  )
}
