import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useState } from 'react'
import { ActionRow } from '../action-row/ActionRow'
import type { Tone } from '../icon-badge/IconBadge'
import { ConfirmDialog } from './ConfirmDialog'

interface ConfirmActionProps {
  label: string
  detail?: string
  icon: IconDefinition
  iconTone?: Tone
  warning: string
  confirmLabel: string
  isDisabled: boolean
  onConfirm: () => void
}

/** Destructive action: the row opens a dialog that says what is lost; nothing runs before the red button. */
export function ConfirmAction({ label, detail, icon, iconTone = 'danger', warning, confirmLabel, isDisabled, onConfirm }: ConfirmActionProps) {
  const [isAsking, setIsAsking] = useState(false)
  const confirm = () => {
    setIsAsking(false)
    onConfirm()
  }
  return (
    <>
      <ActionRow label={label} detail={detail} icon={icon} tone={iconTone} isDisabled={isDisabled} onClick={() => setIsAsking(true)} />
      {isAsking && <ConfirmDialog title={label} warning={warning} confirmLabel={confirmLabel} onConfirm={confirm} onCancel={() => setIsAsking(false)} />}
    </>
  )
}
