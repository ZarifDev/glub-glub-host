import { faClock, faUser } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { CSSProperties, ReactNode } from 'react'
import type { RecoveryAction, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { Button } from '../button/Button'
import { ProgressRing } from '../progress-ring/ProgressRing'
import { RECOVERY_ICONS, RECOVERY_LABELS } from '../recovery-row/recovery-actions'
import { describeServerHero } from './describe-server-hero'
import { ServerGlow } from './ServerGlow'
import { ServerHeroIcon } from './ServerHeroIcon'
import { glowPaletteName, type ServerGlowProfiles } from './server-glow-tuning'
import { resolveServerGlow, resolveServerGlowTuning, type ServerGlowSelection, type ServerGlowStateProfiles } from './server-glow-states'
import './server-status.css'

interface ServerStatusProps {
  status: SessionStatus
  sync: SyncStatus
  title: ReactNode
  actionError?: string
  recovery?: { action: RecoveryAction; isBusy?: boolean; onClick: () => void }
  glowProfiles?: ServerGlowProfiles
  glowStateProfiles?: ServerGlowStateProfiles
  glowSelection?: ServerGlowSelection
}

export function ServerStatus({ status, sync, title, actionError, recovery, glowProfiles, glowStateProfiles, glowSelection }: ServerStatusProps) {
  const view = describeServerHero(status, sync, actionError, recovery?.action)
  const appearance = resolveServerGlow(view.glowState, glowSelection)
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
    <section className="server-hero" data-appearance={appearance ?? 'neutral'} data-tone={view.tone}
      data-glow-motion={Boolean(tuning && tuning.playback !== 'static') || undefined} style={glowStyle}>
      <ServerGlow appearance={appearance ?? 'neutral'} tuning={tuning} />
      <div className="server-hero-heading">
        <h1 className="screen-title">{title}</h1>
        <p className="server-hero-feedback" role="status" aria-atomic="true" title={view.feedback}>
          <span className="motion-reveal" key={status.phase + ':' + view.appearance + ':' + view.tone}>{view.feedback}</span>
        </p>
      </div>
      <div className="server-hero-status" aria-hidden="true">
        <ProgressRing isActive={!view.isStopped && view.showsProgress} fraction={view.fraction}>
          <ServerHeroIcon icon={view.icon} cutout={view.cutout} tone={view.tone} isAsleep={view.isStopped} isSpinning={view.isSpinning} />
        </ProgressRing>
      </div>
      {(recovery || view.players !== undefined) && (
        <div className="server-hero-footer">
          {view.players !== undefined && (
            <div className="server-hero-metadata motion-reveal">
              <span title="Jogadores online">
                <FontAwesomeIcon icon={faUser} aria-label="Jogadores online" /> {view.players}
              </span>
              {view.startedAt && <span title="Horário de abertura"><FontAwesomeIcon icon={faClock} aria-label="Aberto às" /> {view.startedAt}</span>}
            </div>
          )}
          {recovery && (
            <div className="server-hero-recovery motion-reveal">
              <Button
                size="compact"
                label={RECOVERY_LABELS[recovery.action]}
                icon={RECOVERY_ICONS[recovery.action]}
                isBusy={recovery.isBusy}
                onClick={recovery.onClick}
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
