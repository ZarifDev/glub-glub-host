import { faClock, faUser } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import type { SessionStatus, SyncStatus, TransferProgress } from '../../../../shared/contract'
import { Button } from '../button/Button'
import { RECOVERY_ICONS, RECOVERY_LABELS, type OfferedRecovery } from '../recovery-row/recovery-actions'
import { describeModsTransfer, describeServerHero } from './describe-server-hero'
import { ServerHero, type ServerGlowChoices } from './ServerHero'

interface ServerStatusProps extends ServerGlowChoices {
  status: SessionStatus
  sync: SyncStatus
  title: ReactNode
  /** Mods on their way up, shown while the server is off. */
  modsProgress?: TransferProgress
  actionError?: string
  recovery?: OfferedRecovery
  /** The main button already offers it. */
  isRecoveryOnMainButton?: boolean
}

export function ServerStatus({ status, sync, title, modsProgress, actionError, recovery, isRecoveryOnMainButton, ...glowChoices }: ServerStatusProps) {
  const isSendingMods = modsProgress !== undefined && status.phase === 'idle' && !actionError
  const view = isSendingMods ? describeModsTransfer(modsProgress) : describeServerHero(status, sync, actionError, recovery?.action)
  const heroRecovery = isRecoveryOnMainButton ? undefined : recovery
  const footer = (heroRecovery || view.players !== undefined) && (
    <>
      {view.players !== undefined && (
        <div className="server-hero-metadata motion-reveal">
          <span title="Jogadores online">
            <FontAwesomeIcon icon={faUser} aria-label="Jogadores online" /> <span>{view.players}</span>
          </span>
          {view.startedAt && <span title="Horário de abertura"><FontAwesomeIcon icon={faClock} aria-label="Aberto às" /> {view.startedAt}</span>}
        </div>
      )}
      {heroRecovery && (
        <div className="server-hero-recovery motion-reveal">
          <Button
            size="compact"
            label={RECOVERY_LABELS[heroRecovery.action]}
            icon={RECOVERY_ICONS[heroRecovery.action]}
            isBusy={heroRecovery.isBusy}
            onClick={heroRecovery.onClick}
          />
        </div>
      )}
    </>
  )
  return <ServerHero {...glowChoices} view={view} title={title} feedbackKey={`${isSendingMods ? 'mods' : status.phase}:${view.appearance}:${view.tone}`} footer={footer} />
}
