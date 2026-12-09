import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import './icon-badge.css'

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'muted'

interface IconBadgeProps {
  icon: IconDefinition
  tone: Tone
  isSpinning?: boolean
}

export function IconBadge({ icon, tone, isSpinning }: IconBadgeProps) {
  return (
    <div className="icon-badge" data-tone={tone}>
      <FontAwesomeIcon icon={icon} spin={isSpinning} />
    </div>
  )
}
