import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './icon-button.css'

interface IconButtonProps {
  icon: IconDefinition
  label: string
  isDestructive?: boolean
  isDisabled?: boolean
  variant?: 'prominent'
  onClick: () => void
}

export function IconButton({ icon, label, isDestructive, isDisabled, variant, onClick }: IconButtonProps) {
  return (
    <button className="icon-button" data-variant={variant} data-destructive={isDestructive || undefined} type="button" aria-label={label} title={label} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onClick}>
      <span className="motion-reveal" key={icon.iconName} aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
    </button>
  )
}
