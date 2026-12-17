import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faChevronRight, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { IconBadge, type Tone } from '../icon-badge/IconBadge'
import { MorphIcon } from '../morph-icon/MorphIcon'
import './action-row.css'

interface ActionRowProps {
  label: string
  detail?: string
  hint?: string
  actionText?: string
  icon?: IconDefinition
  tone?: Tone
  leading?: ReactNode
  trailingIcon?: IconDefinition
  isBusy?: boolean
  isDisabled?: boolean
  onClick: () => void
}

export function ActionRow(props: ActionRowProps) {
  const { label, detail, hint, actionText, icon, tone = 'accent', leading, trailingIcon = faChevronRight } = props
  const { isBusy, isDisabled, onClick } = props
  return (
    <button className="list-row action-row" type="button" title={hint} disabled={isDisabled || isBusy} onMouseDown={skipMouseFocus} onClick={onClick}>
      {leading ?? (icon && <IconBadge icon={icon} tone={tone} size="row" />)}
      <span className={`action-row-label${tone === 'danger' ? ' tone-danger' : ''}`}>{label}</span>
      {detail && <span className="action-row-detail">{detail}</span>}
      {actionText && <span className="action-row-text">{actionText}</span>}
      <MorphIcon className="action-row-trailing tone-muted" icon={isBusy ? faSpinner : actionText ? undefined : trailingIcon} isSpinning={isBusy} />
    </button>
  )
}
