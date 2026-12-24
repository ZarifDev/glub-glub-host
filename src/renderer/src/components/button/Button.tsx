import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faSpinner } from '@fortawesome/free-solid-svg-icons'
import { MorphIcon } from '../morph-icon/MorphIcon'
import { skipMouseFocus } from './skip-mouse-focus'
import './button.css'

type ButtonVariant = 'primary' | 'surface' | 'success' | 'secondary' | 'neutral-secondary' | 'success-secondary' | 'danger' | 'danger-secondary'

interface ButtonProps {
  label: string
  hint?: string
  icon?: IconDefinition
  iconUrl?: string
  variant?: ButtonVariant
  size?: 'compact' | 'prominent'
  isBusy?: boolean
  isDisabled?: boolean
  isSubmit?: boolean
  isPressed?: boolean
  /** Seconds until it opens, in the place of the icon that comes after. */
  countdown?: number
  onClick?: () => void
}

export function Button({ label, hint, icon, iconUrl, variant = 'primary', size, isBusy, isDisabled, isSubmit, isPressed, countdown, onClick }: ButtonProps) {
  const showImage = !isBusy && Boolean(iconUrl)
  const hasIcon = Boolean(isBusy || icon || iconUrl || countdown)
  return (
    <button
      className="button"
      data-variant={variant}
      data-size={size}
      data-busy={isBusy || undefined}
      aria-pressed={isPressed}
      title={hint}
      type={isSubmit ? 'submit' : 'button'}
      disabled={isDisabled || isBusy}
      onMouseDown={skipMouseFocus}
      onClick={onClick}
    >
      <span className="button-icon" data-image={showImage || undefined} data-empty={!hasIcon || undefined} aria-hidden="true">
        {countdown ? <span className="button-countdown">{countdown}</span> : <MorphIcon icon={isBusy ? faSpinner : icon} isSpinning={isBusy} />}
        {showImage && <img className="button-icon-image motion-reveal" key={iconUrl} src={iconUrl} alt="" />}
      </span>
      <span className="button-label motion-reveal" key={label}>{label}</span>
    </button>
  )
}
