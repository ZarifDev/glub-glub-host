import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './action-pair.css'

interface Action {
  label: string
  icon: IconDefinition
  hint: string
  onClick: () => void
}

interface ActionPairProps {
  primary: Action
  secondary: Action
  tone?: 'neutral' | 'success'
  isDisabled?: boolean
}

/** Two ways forward sharing one pill, the usual one filled. */
export function ActionPair({ primary, secondary, tone = 'neutral', isDisabled }: ActionPairProps) {
  return (
    <div className="action-pair" data-tone={tone}>
      {[primary, secondary].map(({ label, icon, hint, onClick }, index) => (
        <button key={label} className="action-pair-button" data-primary={index === 0 || undefined} type="button" title={hint} disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onClick}>
          <FontAwesomeIcon icon={icon} />
          {label}
        </button>
      ))}
    </div>
  )
}
