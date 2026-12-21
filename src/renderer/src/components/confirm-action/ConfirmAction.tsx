import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useState } from 'react'
import { ActionRow } from '../action-row/ActionRow'
import { ConfirmDialog } from './ConfirmDialog'

interface ConfirmActionProps {
  label: string
  icon: IconDefinition
  warning: string
  confirmLabel: string
  isDisabled: boolean
  onConfirm: () => void
}

/** Destructive action: the row opens a dialog that says what is lost; nothing runs before the red button. */
export function ConfirmAction({ label, icon, warning, confirmLabel, isDisabled, onConfirm }: ConfirmActionProps) {
  const [isAsking, setIsAsking] = useState(false)
  const confirm = () => {
    setIsAsking(false)
    onConfirm()
  }
  return (
    <>
      <ActionRow label={label} icon={icon} tone="danger" isDisabled={isDisabled} onClick={() => setIsAsking(true)} />
      {isAsking && <ConfirmDialog title={label} warning={warning} confirmLabel={confirmLabel} onConfirm={confirm} onCancel={() => setIsAsking(false)} />}
    </>
  )
}
