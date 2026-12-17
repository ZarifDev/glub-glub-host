import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faCheck, faTrash } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useState, type ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { IconBadge, type Tone } from '../icon-badge/IconBadge'
import './removable-row.css'

interface RemovableRowProps {
  name: string
  detail?: ReactNode
  icon: IconDefinition
  tone: Tone
  warning: string
  confirmLabel: string
  /** Missing for members who cannot change the mods. */
  onRemove?: () => void
  isDisabled: boolean
  mark?: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }
}

/** A list item, not an action: only its trash takes a click, and it asks first. */
export function RemovableRow({ name, detail, icon, tone, warning, confirmLabel, onRemove, isDisabled, mark }: RemovableRowProps) {
  const [isAsking, setIsAsking] = useState(false)
  const confirm = () => {
    setIsAsking(false)
    onRemove?.()
  }
  return (
    <div className="list-row removable-row">
      <IconBadge icon={icon} tone={tone} size="row" />
      <span className="removable-row-name" title={name}>
        {name}
      </span>
      {detail && <span className="removable-row-detail">{detail}</span>}
      {mark && (
        <button className="removable-row-mark" type="button" role="checkbox" aria-checked={mark.isOn} onMouseDown={skipMouseFocus} onClick={() => mark.onChange(!mark.isOn)}>
          <span className="removable-row-checkbox" aria-hidden="true">
            <FontAwesomeIcon className="removable-row-checkmark" icon={faCheck} />
          </span>
          {mark.label}
        </button>
      )}
      {onRemove && (
        <button className="removable-row-remove" type="button" aria-label={`${confirmLabel}: ${name}`} title={confirmLabel} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={() => setIsAsking(true)}>
          <FontAwesomeIcon icon={faTrash} />
        </button>
      )}
      {isAsking && onRemove && <ConfirmDialog title={name} warning={warning} confirmLabel={confirmLabel} onConfirm={confirm} onCancel={() => setIsAsking(false)} />}
    </div>
  )
}
