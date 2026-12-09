import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import type { Tone } from '../icon-badge/IconBadge'
import { Spinner } from '../spinner/Spinner'
import './list-row.css'

interface ListRowProps {
  label: string
  value?: string
  action?: string
  icon?: IconDefinition
  iconTone?: Tone
  labelTone?: Tone
  leading?: ReactNode
  trailingIcon?: IconDefinition
  trailingTone?: Tone
  isBusy?: boolean
  isDisabled?: boolean
  onClick?: () => void
}

export function ListRow(props: ListRowProps) {
  const { label, value, action, icon, iconTone, labelTone, leading, trailingIcon, trailingTone } = props
  const { isBusy, isDisabled, onClick } = props
  const content = (
    <>
      {leading}
      {icon && <FontAwesomeIcon className={`list-row-icon tone-${iconTone ?? 'accent'}`} icon={icon} />}
      <span className={`list-row-label${value ? '' : ' list-row-label-grow'}${labelTone ? ` tone-${labelTone}` : ''}`}>{label}</span>
      {value && <span className="list-row-value">{value}</span>}
      {action && <span className="list-row-action">{action}</span>}
      {isBusy ? (
        <Spinner className="list-row-trailing tone-muted" />
      ) : (
        trailingIcon && <FontAwesomeIcon className={`list-row-trailing tone-${trailingTone ?? 'muted'}`} icon={trailingIcon} />
      )}
    </>
  )
  if (!onClick) return <div className="list-row">{content}</div>
  return (
    <button className="list-row" type="button" disabled={isDisabled || isBusy} onMouseDown={skipMouseFocus} onClick={onClick}>
      {content}
    </button>
  )
}
