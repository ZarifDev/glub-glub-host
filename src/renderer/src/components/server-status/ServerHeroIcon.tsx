import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useState } from 'react'
import type { Tone } from '../icon-badge/IconBadge'
import '../icon-badge/icon-badge.css'
import { getFullSizeIconPath } from '../morph-icon/icon-path'
import { MorphIcon } from '../morph-icon/MorphIcon'
import { ServerAsleepFace } from './ServerAsleepFace'
import { getServerAsleepPath } from './server-asleep-path'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

interface ServerHeroIconProps {
  icon: IconDefinition
  cutout?: IconDefinition
  tone: Tone
  isAsleep: boolean
  isSpinning?: boolean
}

export function ServerHeroIcon({ icon, cutout, tone, isAsleep, isSpinning }: ServerHeroIconProps) {
  const [isFaceDrawn, setIsFaceDrawn] = useState(isAsleep)
  // The next time it sleeps, the icon has to become the face again before breathing.
  if (!isAsleep && isFaceDrawn) setIsFaceDrawn(false)
  return (
    <div className="icon-badge server-hero-icon" data-size="state" data-tone={tone} data-asleep={isAsleep || undefined}>
      <MorphIcon
        outline={isAsleep ? getServerAsleepPath() : getFullSizeIconPath(icon, cutout)}
        isSpinning={isSpinning}
        onSettle={() => setIsFaceDrawn(isAsleep)}
      />
      <ServerAsleepFace isBreathing={isAsleep && isFaceDrawn && !window.matchMedia(REDUCED_MOTION).matches} />
    </div>
  )
}
