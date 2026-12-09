import type { TransferProgress } from '../../../../shared/contract'
import { TransferBar } from './TransferBar'
import './transfer-row.css'

export function TransferRow({ progress }: { progress?: TransferProgress }) {
  return (
    <div className="transfer-row">
      <TransferBar progress={progress} />
    </div>
  )
}
