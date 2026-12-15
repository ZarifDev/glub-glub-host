import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './icon-button.css'

interface IconButtonProps {
  icon: IconDefinition
  label: string
  isDestructive?: boolean
  isDisabled?: boolean
  onClick: () => void
}

export function IconButton({ icon, label, isDestructive, isDisabled, onClick }: IconButtonProps) {
  return (
    <button className="icon-button" data-destructive={isDestructive || undefined} type="button" aria-label={label} title={label} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onClick}>
      <FontAwesomeIcon icon={icon} />
    </button>
  )
}
