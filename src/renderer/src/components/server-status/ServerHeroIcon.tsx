import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import type { Tone } from '../icon-badge/IconBadge'
import '../icon-badge/icon-badge.css'
import { MorphIcon } from '../morph-icon/MorphIcon'
import { getServerAsleepPath } from './server-asleep-path'

interface ServerHeroIconProps {
  icon: IconDefinition
  cutout?: IconDefinition
  tone: Tone
  isAsleep: boolean
  isSpinning?: boolean
}

export function ServerHeroIcon({ icon, cutout, tone, isAsleep, isSpinning }: ServerHeroIconProps) {
  return (
    <div className="icon-badge server-hero-icon" data-size="state" data-tone={tone} data-asleep={isAsleep || undefined}>
      <MorphIcon icon={icon} cutout={cutout} outline={isAsleep ? getServerAsleepPath() : undefined} isSpinning={isSpinning} />
      {isAsleep && <span className="server-hero-asleep-animation" />}
    </div>
  )
}
