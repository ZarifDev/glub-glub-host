import type { CSSProperties, ReactNode } from 'react'
import { ProgressRing } from '../progress-ring/ProgressRing'
import type { ServerHeroView } from './describe-server-hero'
import { ServerGlow } from './ServerGlow'
import { ServerHeroIcon } from './ServerHeroIcon'
import { glowPaletteName, type ServerGlowProfiles } from './server-glow-tuning'
import { resolveServerGlow, resolveServerGlowTuning, type ServerGlowSelection, type ServerGlowStateProfiles } from './server-glow-states'
import './server-status.css'

export interface ServerGlowChoices {
  glowProfiles?: ServerGlowProfiles
  glowStateProfiles?: ServerGlowStateProfiles
  glowSelection?: ServerGlowSelection
}

interface ServerHeroProps extends ServerGlowChoices {
  view: ServerHeroView
  title: ReactNode
  /** Changes when the feedback is another message, and not the same one going on. */
  feedbackKey: string
  /** Shrunk to the field the name is typed in, with no light behind it. */
  isField?: boolean
  footer?: ReactNode
}

/** The card a server opens with, in whatever state it is told to show. */
export function ServerHero({ view, title, feedbackKey, isField, footer, glowProfiles, glowStateProfiles, glowSelection }: ServerHeroProps) {
  const appearance = isField ? undefined : resolveServerGlow(view.glowState, glowSelection)
  const tuning = appearance ? resolveServerGlowTuning(view.glowState, glowProfiles, glowStateProfiles) : undefined
  const palette = tuning?.palette
  const paletteName = appearance && glowPaletteName(appearance)
  const glowStyle = tuning && ({
    '--hero-backdrop': palette?.backdrop,
    '--hero-ambient': palette?.ambient,
    '--hero-crest': palette?.crest,
    '--hero-light': palette?.light,
    '--hero-cool': palette?.cool ?? `var(--server-${paletteName}-cool)`,
    '--hero-warm': palette?.warm ?? `var(--server-${paletteName}-warm)`,
    '--hero-fallback-speed': tuning.speed / 100,
    '--hero-fallback-morph-speed': tuning.morphSpeed / 100,
    '--hero-fallback-travel-playback': tuning.speed > 0 ? 'running' : 'paused',
    '--hero-fallback-morph-playback': tuning.morphSpeed > 0 ? 'running' : 'paused',
    '--hero-edge-definition': tuning.definition / (tuning.definition + 100),
    '--hero-fallback-deformation': tuning.shape / 100,
    '--hero-fallback-size': tuning.size / 100,
    '--hero-fallback-stretch': tuning.stretch / 100,
    '--hero-fallback-position': tuning.position / 100,
    '--hero-fallback-direction': `${tuning.direction}deg`,
    '--hero-fallback-tilt': `${tuning.formAngle}deg`,
    '--hero-fallback-softness': tuning.softness / (tuning.softness + 65),
    '--hero-fallback-saturation': tuning.saturation / 100,
    '--hero-fallback-color': tuning.color / 100,
    '--hero-fallback-warmth': tuning.yellow / 100
  } as CSSProperties)
  return (
    <section className="server-hero" data-field={isField || undefined} data-appearance={appearance ?? 'neutral'} data-tone={view.tone}
      data-glow-motion={Boolean(tuning && tuning.playback !== 'static') || undefined} style={glowStyle}>
      <ServerGlow appearance={appearance ?? 'neutral'} tuning={tuning} />
      <div className="server-hero-heading">
        <h1 className="screen-title">{title}</h1>
        <p className="server-hero-feedback" role="status" aria-atomic="true" title={view.feedback}>
          <span className="motion-reveal" key={feedbackKey}>{view.feedback}</span>
        </p>
      </div>
      <div className="server-hero-status" aria-hidden="true">
        <ProgressRing isActive={!view.isStopped && view.showsProgress} fraction={view.fraction}>
          <ServerHeroIcon icon={view.icon} cutout={view.cutout} tone={view.tone} isAsleep={view.isStopped} isSpinning={view.isSpinning} />
        </ProgressRing>
      </div>
      {footer && <div className="server-hero-footer">{footer}</div>}
    </section>
  )
}
