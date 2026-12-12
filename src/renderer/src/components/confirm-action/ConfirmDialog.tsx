import { useEffect, useRef } from 'react'
import type { MouseEvent, SyntheticEvent } from 'react'
import { Button } from '../button/Button'
import './confirm-dialog.css'

interface ConfirmDialogProps {
  title: string
  warning: string
  confirmLabel: string
  isBusy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Floats over the screen, so asking never moves the content under it. */
export function ConfirmDialog({ title, warning, confirmLabel, isBusy, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  // Esc and a click outside cancel, but never while the action is running.
  const dismiss = (event: SyntheticEvent) => {
    event.preventDefault()
    if (!isBusy) onCancel()
  }
  const dismissOutside = (event: MouseEvent) => {
    if (event.target === event.currentTarget) dismiss(event)
  }

  return (
    <dialog ref={dialog} className="confirm-dialog" aria-label={title} onCancel={dismiss} onClick={dismissOutside}>
      <div className="confirm-dialog-body">
        <h3 className="confirm-dialog-title">{title}</h3>
        <p className="confirm-dialog-warning">{warning}</p>
        <Button label={confirmLabel} variant="danger" isBusy={isBusy} onClick={onConfirm} />
        <Button label="Cancelar" variant="danger-secondary" isDisabled={isBusy} onClick={onCancel} />
      </div>
    </dialog>
  )
}
