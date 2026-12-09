import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { ReactNode } from 'react'
import { useConfirmation } from '../../hooks/use-confirmation'
import { ListRow } from '../list-row/ListRow'

interface ConfirmRowProps {
  label: string
  confirmLabel: string
  icon?: IconDefinition
  leading?: ReactNode
  action?: string
  isDisabled: boolean
  onConfirm: () => void
}

/** Destructive row: the first click arms it, a second click within the confirmation window runs it. */
export function ConfirmRow({ label, confirmLabel, icon, leading, action, isDisabled, onConfirm }: ConfirmRowProps) {
  const { isArmed, arm, disarm } = useConfirmation()
  const confirm = () => {
    disarm()
    onConfirm()
  }
  return (
    <ListRow
      label={isArmed ? confirmLabel : label}
      leading={leading}
      icon={icon}
      iconTone="danger"
      labelTone={isArmed ? 'danger' : undefined}
      action={isArmed ? undefined : action}
      isDisabled={isDisabled}
      onClick={isArmed ? confirm : arm}
    />
  )
}
