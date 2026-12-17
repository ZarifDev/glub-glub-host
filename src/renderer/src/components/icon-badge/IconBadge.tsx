import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { MorphIcon } from '../morph-icon/MorphIcon'
import './icon-badge.css'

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
      <MorphIcon icon={icon} cutout={cutout} isSpinning={isSpinning} />
    </div>
  )
}
