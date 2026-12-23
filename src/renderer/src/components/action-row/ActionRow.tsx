import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faChevronRight, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { IconBadge, type Tone } from '../icon-badge/IconBadge'
import { MorphIcon } from '../morph-icon/MorphIcon'
import './action-row.css'

interface ActionRowProps {
  label: string
  hint?: string
  detail?: string
  actionText?: string
  icon?: IconDefinition
  tone?: Tone
  leading?: ReactNode
  trailingIcon?: IconDefinition
  /** Floats over the row, such as what a copy answers. */
  feedback?: ReactNode
  isBusy?: boolean
  isDisabled?: boolean
  onClick: () => void
}

export function ActionRow(props: ActionRowProps) {
  const { label, hint, detail, actionText, icon, tone = 'accent', leading, trailingIcon = faChevronRight, feedback } = props
  const { isBusy, isDisabled, onClick } = props
  return (
    <button className="list-row action-row copy-anchor" type="button" title={hint} disabled={isDisabled || isBusy} onMouseDown={skipMouseFocus} onClick={onClick}>
      {leading ?? (icon && <IconBadge icon={icon} tone={tone} size="row" />)}
      <span className={`action-row-label${tone === 'danger' ? ' tone-danger' : ''}`}>{label}</span>
      {detail && <span className="action-row-detail">{detail}</span>}
      {actionText && <span className="action-row-text">{actionText}</span>}
      <MorphIcon className={`action-row-trailing row-trailing-icon tone-muted${feedback ? ' copy-target' : ''}`} icon={isBusy ? faSpinner : actionText ? undefined : trailingIcon} isSpinning={isBusy} />
      {feedback}
    </button>
  )
}
