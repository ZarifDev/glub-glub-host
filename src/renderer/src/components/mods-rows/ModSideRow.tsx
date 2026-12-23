import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { ReactNode } from 'react'
import { IconBadge } from '../icon-badge/IconBadge'
import { RemovalSlot } from '../removal-slot/RemovalSlot'
import { SelectRow } from '../select-row/SelectRow'

const REMOVE_CHOICE = 'remove'
const SIDE_OPTIONS = [
  { value: 'shared', label: 'Servidor' },
  { value: 'client', label: 'Client-side' },
  { value: REMOVE_CHOICE, label: 'Remover', isDestructive: true }
]

interface ModSideRowProps {
  name: string
  icon: IconDefinition
  warning: string
  note?: ReactNode
  isGameOnly: boolean
  isDisabled: boolean
  onSideChange: (isGameOnly: boolean) => void
  removalKey: string
  onRemove: () => Promise<(() => void) | undefined>
}

/** One control for the whole mod: where it runs, or taking it out, which asks first. */
export function ModSideRow({ name, icon, warning, note, isGameOnly, isDisabled, onSideChange, removalKey, onRemove }: ModSideRowProps) {
  return (
    <RemovalSlot title={name} warning={warning} confirmLabel="Remover" removalKey={removalKey} onRemove={onRemove}>
      {(askRemoval) => (
        <SelectRow
          label={name}
          hint="Servidor: roda no servidor e no jogo. Client-side: só no jogo"
          leading={<IconBadge icon={icon} tone="accent" size="row" />}
          note={note}
          value={isGameOnly ? 'client' : 'shared'}
          options={SIDE_OPTIONS}
          isDisabled={isDisabled}
          onChange={(choice) => (choice === REMOVE_CHOICE ? askRemoval() : onSideChange(choice === 'client'))}
        />
      )}
    </RemovalSlot>
  )
}
