import type { TransferProgress } from '../../../../shared/contract'
import { describeTransferProgress } from '../../format/format-bytes'
import { formatRemaining } from '../../format/format-remaining'
import { formatSpeed } from '../../format/format-speed'
import { useTransferSpeed } from '../../hooks/use-transfer-speed'
import './transfer-bar.css'

export function TransferBar({ progress }: { progress?: TransferProgress }) {
  const speed = useTransferSpeed(progress)
  const transfer = describeTransferProgress(progress)
  return (
    <div className="transfer-bar">
      <div className="transfer-bar-track">
        <div
          className="transfer-bar-fill"
          data-indeterminate={!transfer || undefined}
          style={transfer ? { width: `${transfer.fraction * 100}%` } : undefined}
        />
      </div>
      {transfer && (
        <p className="transfer-bar-caption">
          <span>{transfer.text}</span>
          {progress && speed !== undefined && speed > 0 && (
            <span>
              {formatSpeed(speed)} · {formatRemaining((progress.totalBytes - progress.doneBytes) / speed)}
            </span>
          )}
        </p>
      )}
    </div>
  )
}
