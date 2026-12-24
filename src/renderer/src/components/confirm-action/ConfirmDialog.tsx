import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, SyntheticEvent } from 'react'
import { Button } from '../button/Button'
import './confirm-dialog.css'
import { settleAnimations } from './settle-animations'

const READING_SECONDS = 5
const MS_PER_SECOND = 1_000

interface ConfirmDialogProps {
  title: string
  warning: string
  confirmLabel: string
  /** For what cannot be taken back: the button only opens after the time it takes to read, and then shows this icon. */
  readingIcon?: IconDefinition
  /** Another way to say yes, without what the first one takes away. */
  alternative?: { label: string; onConfirm: () => void }
  onConfirm: () => void
  onCancel: () => void
}

/** Floats over the screen, so asking never moves the content under it. */
export function ConfirmDialog({ title, warning, confirmLabel, readingIcon, alternative, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.focus()
  }, [])

  const [secondsLeft, setSecondsLeft] = useState(readingIcon ? READING_SECONDS : 0)
  useEffect(() => {
    if (secondsLeft === 0) return
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), MS_PER_SECOND)
    return () => clearTimeout(timer)
  }, [secondsLeft])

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
        <Button label={confirmLabel} icon={readingIcon} countdown={secondsLeft} variant="danger" isDisabled={secondsLeft > 0} onClick={() => void finish(onConfirm)} />
        {alternative && <Button label={alternative.label} variant="secondary" onClick={() => void finish(alternative.onConfirm)} />}
        <Button label="Cancelar" variant="danger-secondary" onClick={() => void finish(onCancel)} />
      </div>
    </dialog>
  )
}
