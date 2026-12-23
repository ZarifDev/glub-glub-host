import { useEffect, useRef } from 'react'
import type { MouseEvent, SyntheticEvent } from 'react'
import { Button } from '../button/Button'
import './confirm-dialog.css'
import { settleAnimations } from './settle-animations'

interface ConfirmDialogProps {
  title: string
  warning: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Floats over the screen, so asking never moves the content under it. */
export function ConfirmDialog({ title, warning, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.focus()
  }, [])

  const finish = async (action: () => void) => {
    const element = dialog.current
    if (!element?.open) return
    element.close()
    await settleAnimations(element)
    if (dialog.current === element) action()
  }

  const dismiss = (event: SyntheticEvent) => {
    event.preventDefault()
    void finish(onCancel)
  }
  const dismissOutside = (event: MouseEvent) => {
    if (event.target === event.currentTarget) dismiss(event)
  }

  return (
    <dialog ref={dialog} className="confirm-dialog" aria-label={title} onCancel={dismiss} onClick={dismissOutside}>
      <div className="confirm-dialog-body">
        <h3 className="confirm-dialog-title">{title}</h3>
        <p className="confirm-dialog-warning">{warning}</p>
        <Button label={confirmLabel} variant="danger" onClick={() => void finish(onConfirm)} />
        <Button label="Cancelar" variant="danger-secondary" onClick={() => void finish(onCancel)} />
      </div>
    </dialog>
  )
}
