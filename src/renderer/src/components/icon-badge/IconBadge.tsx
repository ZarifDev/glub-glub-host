import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import './icon-badge.css'

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'muted'

interface IconBadgeProps {
  icon: IconDefinition
  tone: Tone
  size?: 'panel' | 'row' | 'state'
  isSpinning?: boolean
}

export function IconBadge({ icon, tone, size = 'panel', isSpinning }: IconBadgeProps) {
  return (
    <div className="icon-badge" data-tone={tone} data-size={size}>
      <FontAwesomeIcon icon={icon} spin={isSpinning} />
    </div>
  )
}
