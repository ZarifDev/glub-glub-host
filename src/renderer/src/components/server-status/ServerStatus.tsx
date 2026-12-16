import { faClock, faUser } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import type { RecoveryAction, SessionStatus, SyncStatus } from '../../../../shared/contract'
import { Button } from '../button/Button'
import { IconBadge } from '../icon-badge/IconBadge'
import { ProgressRing } from '../progress-ring/ProgressRing'
import { RECOVERY_ICONS, RECOVERY_LABELS } from '../recovery-row/recovery-actions'
import { describeServerHero } from './describe-server-hero'
import { ServerGlow } from './ServerGlow'
import './server-status.css'

interface ServerStatusProps {
  status: SessionStatus
  sync: SyncStatus
  title: ReactNode
  actionError?: string
  recovery?: { action: RecoveryAction; isBusy?: boolean; onClick: () => void }
}

export function ServerStatus({ status, sync, title, actionError, recovery }: ServerStatusProps) {
  const view = describeServerHero(status, sync, actionError, recovery?.action)
  return (
    <section className="server-hero" data-appearance={view.appearance} data-tone={view.tone}>
      <ServerGlow appearance={view.appearance} />
      <div className="server-hero-heading">
        <h1 className="screen-title">{title}</h1>
        <p className="server-hero-feedback" role="status" aria-atomic="true" title={view.feedback}>
          <span className="motion-reveal" key={status.phase + ':' + view.appearance + ':' + view.tone}>{view.feedback}</span>
        </p>
        {recovery && (
          <div className="server-hero-recovery motion-reveal">
            <Button
              size="compact"
              variant="secondary"
              label={RECOVERY_LABELS[recovery.action]}
              icon={RECOVERY_ICONS[recovery.action]}
              isBusy={recovery.isBusy}
              onClick={recovery.onClick}
            />
          </div>
        )}
      </div>
      <div className="server-hero-status" aria-hidden="true">
        {view.isStopped ? <span className="server-hero-asleep motion-reveal" /> : (
          <ProgressRing isActive={view.showsProgress} fraction={view.fraction}>
            <div className="motion-reveal" key={view.icon.iconName}>
              <IconBadge icon={view.icon} cutout={view.cutout} tone={view.tone} size="state" isSpinning={view.isSpinning} />
            </div>
          </ProgressRing>
        )}
      </div>
      {view.players !== undefined && (
        <div className="server-hero-metadata motion-reveal">
          <span title="Jogadores online">
            <FontAwesomeIcon icon={faUser} aria-label="Jogadores online" /> {view.players}
          </span>
          {view.startedAt && <span title="Horário de abertura"><FontAwesomeIcon icon={faClock} aria-label="Aberto às" /> {view.startedAt}</span>}
        </div>
      )}
    </section>
  )
}
