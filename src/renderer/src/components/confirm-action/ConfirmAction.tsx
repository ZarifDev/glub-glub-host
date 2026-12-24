import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useState } from 'react'
import { Button } from '../button/Button'
import { ConfirmDialog } from './ConfirmDialog'

interface ConfirmActionProps {
  label: string
  hint?: string
  icon: IconDefinition
  warning: string
  confirmLabel: string
  isReadingRequired?: boolean
  isDisabled: boolean
  size?: 'prominent'
  /** Beside a primary action of the tab, its outline is of the same colour. */
  variant?: 'secondary' | 'danger-secondary'
  onConfirm: () => void
}

/** Destructive action: the button opens a dialog that says what is lost; nothing runs before the red button. */
export function ConfirmAction({ label, hint, icon, warning, confirmLabel, isReadingRequired, isDisabled, size, variant = 'danger-secondary', onConfirm }: ConfirmActionProps) {
  const [isAsking, setIsAsking] = useState(false)
  const confirm = () => {
    setIsAsking(false)
    onConfirm()
  }
  return (
    <>
      <Button label={label} hint={hint} variant={variant} size={size} icon={icon} isDisabled={isDisabled} onClick={() => setIsAsking(true)} />
      {isAsking && <ConfirmDialog title={label} warning={warning} confirmLabel={confirmLabel} readingIcon={isReadingRequired ? icon : undefined} onConfirm={confirm} onCancel={() => setIsAsking(false)} />}
    </>
  )
}
