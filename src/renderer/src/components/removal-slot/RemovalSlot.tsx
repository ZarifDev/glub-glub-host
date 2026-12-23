import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { settleAnimations } from '../confirm-action/settle-animations'
import { setRemoving, useIsRemoving } from './removals'
import './removal-slot.css'

const REMOVING_LABEL = 'Removendo'

interface RemovalSlotProps {
  title: string
  warning: string
  confirmLabel: string
  /** Tells this item apart from every other one that can be removed. */
  removalKey: string
  /** Answers with what takes the item off the list, or with nothing when it could not be removed. */
  onRemove: () => Promise<(() => void) | undefined>
  children: (askRemoval: () => void) => ReactNode
}

/** Holds a row that can be taken out: it asks first, waits dimmed for the removal and only then closes. */
export function RemovalSlot({ title, warning, confirmLabel, removalKey, onRemove, children }: RemovalSlotProps) {
  const slot = useRef<HTMLDivElement>(null)
  const [isAsking, setIsAsking] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const isRemoving = useIsRemoving(removalKey)
  const remove = async () => {
    setIsAsking(false)
    setRemoving(removalKey, true)
    const dropItem = await onRemove()
    if (dropItem) {
      flushSync(() => setIsLeaving(true))
      if (slot.current) await settleAnimations(slot.current)
      dropItem()
    }
    setRemoving(removalKey, false)
    setIsLeaving(false)
  }
  return (
    <div className="removal-slot" ref={slot} data-removing={isRemoving || undefined} data-leaving={isLeaving || undefined} inert={isRemoving}>
      {children(() => setIsAsking(true))}
      {isRemoving && (
        <span className="removal-slot-status" role="status">
          {REMOVING_LABEL}
        </span>
      )}
      {isAsking && <ConfirmDialog title={title} warning={warning} confirmLabel={confirmLabel} onConfirm={() => void remove()} onCancel={() => setIsAsking(false)} />}
    </div>
  )
}
