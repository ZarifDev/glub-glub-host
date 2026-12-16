import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import './icon-badge.css'

const CUTOUT_TRANSFORM = 'shrink-8 down-1'

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'muted'

interface IconBadgeProps {
  icon: IconDefinition
  cutout?: IconDefinition
  tone: Tone
  size?: 'panel' | 'row' | 'state'
  isSpinning?: boolean
}

export function IconBadge({ icon, cutout, tone, size = 'panel', isSpinning }: IconBadgeProps) {
  return (
    <div className="icon-badge" data-tone={tone} data-size={size}>
      <FontAwesomeIcon icon={cutout ?? icon} mask={cutout && icon} transform={cutout && CUTOUT_TRANSFORM} spin={isSpinning} />
    </div>
  )
}
