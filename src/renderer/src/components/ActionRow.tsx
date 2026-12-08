import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

interface ActionRowProps {
  label: string
  value?: string
  icon?: IconDefinition
  iconTone?: string
  trailingIcon?: IconDefinition
  isSpinning?: boolean
  isQuiet?: boolean
  isDisabled?: boolean
  onClick?: () => void
}

export function ActionRow({ label, value, icon, iconTone, trailingIcon, isSpinning, isQuiet, isDisabled, onClick }: ActionRowProps) {
  const content = (
    <>
      {icon && <FontAwesomeIcon className={`row-icon ${iconTone ?? ''}`} icon={icon} spin={isSpinning} />}
      <span className={value ? 'row-label' : 'row-grow'}>{label}</span>
      {value && <span className="row-value">{value}</span>}
      {trailingIcon && <FontAwesomeIcon className="row-trailing" icon={trailingIcon} />}
    </>
  )
  const className = isQuiet ? 'row row-quiet' : 'row'
  if (!onClick) return <div className={className}>{content}</div>
  return (
    <button className={className} disabled={isDisabled} onClick={onClick}>
      {content}
    </button>
  )
}
