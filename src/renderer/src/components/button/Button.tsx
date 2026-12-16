import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { Spinner } from '../spinner/Spinner'
import { skipMouseFocus } from './skip-mouse-focus'
import './button.css'

type ButtonVariant = 'primary' | 'success' | 'secondary' | 'neutral-secondary' | 'success-secondary' | 'danger' | 'danger-secondary'

interface ButtonProps {
  label: string
  icon?: IconDefinition
  variant?: ButtonVariant
  size?: 'compact' | 'prominent'
  isBusy?: boolean
  isDisabled?: boolean
  isSubmit?: boolean
  onClick?: () => void
}

export function Button({ label, icon, variant = 'primary', size, isBusy, isDisabled, isSubmit, onClick }: ButtonProps) {
  return (
    <button
      className="button"
      data-variant={variant}
      data-size={size}
      data-busy={isBusy || undefined}
      type={isSubmit ? 'submit' : 'button'}
      disabled={isDisabled || isBusy}
      onMouseDown={skipMouseFocus}
      onClick={onClick}
    >
      {(isBusy || icon) && (
        <span className="button-icon motion-reveal" key={isBusy ? 'pending' : icon?.iconName} aria-hidden="true">
          {isBusy ? <Spinner /> : icon && <FontAwesomeIcon icon={icon} />}
        </span>
      )}
      <span className="button-label">{label}</span>
    </button>
  )
}
