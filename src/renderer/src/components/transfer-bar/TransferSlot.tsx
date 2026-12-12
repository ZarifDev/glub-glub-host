import type { TransferProgress } from '../../../../shared/contract'
import { TransferBar } from './TransferBar'
import './transfer-slot.css'

/** Keeps its height while idle, so the bar never moves the content when it shows up. */
export function TransferSlot({ isActive, progress }: { isActive: boolean; progress?: TransferProgress }) {
  return <div className="transfer-slot">{isActive && <TransferBar progress={progress} />}</div>
}
