import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faTrash } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { IconBadge, type Tone } from '../icon-badge/IconBadge'
import { RemovalSlot } from '../removal-slot/RemovalSlot'
import './removable-row.css'

interface RemovableRowProps {
  name: string
  detail?: ReactNode
  icon: IconDefinition
  tone: Tone
  warning: string
  confirmLabel: string
  removalKey: string
  onRemove: () => Promise<(() => void) | undefined>
  isDisabled: boolean
}

/** A list item, not an action: only its trash takes a click, and it asks first. */
export function RemovableRow({ name, detail, icon, tone, warning, confirmLabel, removalKey, onRemove, isDisabled }: RemovableRowProps) {
  return (
    <RemovalSlot title={name} warning={warning} confirmLabel={confirmLabel} removalKey={removalKey} onRemove={onRemove}>
      {(askRemoval) => (
        <div className="list-row removable-row">
          <IconBadge icon={icon} tone={tone} size="row" />
          <span className="removable-row-name" title={name}>
            {name}
          </span>
          {detail && <span className="removable-row-detail">{detail}</span>}
          <button className="removable-row-remove" type="button" aria-label={`${confirmLabel}: ${name}`} title={confirmLabel} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={askRemoval}>
            <FontAwesomeIcon className="row-trailing-icon" icon={faTrash} />
          </button>
        </div>
      )}
    </RemovalSlot>
  )
}
