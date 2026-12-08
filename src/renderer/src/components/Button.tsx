import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

type ButtonTone = 'primary' | 'danger' | 'secondary'

const TONE_CLASS: Record<ButtonTone, string> = {
  primary: '',
  danger: ' button-danger',
  secondary: ' button-secondary'
}

interface ButtonProps {
  label: string
  icon?: IconDefinition
  tone?: ButtonTone
  isDisabled?: boolean
  onClick: () => void
}

export function Button({ label, icon, tone = 'primary', isDisabled, onClick }: ButtonProps) {
  return (
    <button className={`button${TONE_CLASS[tone]}`} disabled={isDisabled} onClick={onClick}>
      {icon && <FontAwesomeIcon icon={icon} />}
      {label}
    </button>
  )
}
