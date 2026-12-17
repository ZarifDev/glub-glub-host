import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { MorphIcon } from '../morph-icon/MorphIcon'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './icon-button.css'

interface IconButtonProps {
  icon: IconDefinition
  label: string
  isDestructive?: boolean
  isDisabled?: boolean
  variant?: 'prominent' | 'surface'
  popoverTarget?: string
  onClick?: () => void
}

export function IconButton({ icon, label, isDestructive, isDisabled, variant, popoverTarget, onClick }: IconButtonProps) {
  return (
    <button className="icon-button" data-variant={variant} data-destructive={isDestructive || undefined} type="button" aria-label={label} title={label} popoverTarget={popoverTarget} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onClick}>
      <MorphIcon icon={icon} />
    </button>
  )
}
