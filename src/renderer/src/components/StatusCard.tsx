import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faCloudArrowUp,
  faDownload,
  faServer,
  faSpinner,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { SessionStatus } from '../../../shared/contract'
import { CopyRow } from './CopyRow'

interface StatusView {
  icon: IconDefinition
  tone: string
  title: string
  detail?: string
  isSpinning?: boolean
}

function describePlayers(players: string[]): string {
  return players.length > 0 ? `Online: ${players.join(', ')}` : 'Ninguém online'
}

function describeStatus(status: SessionStatus): StatusView {
  const { phase, message, host, players } = status
  switch (phase) {
    case 'idle':
      return { icon: faServer, tone: 'tone-accent', title: 'Livre', detail: 'Ninguém hospeda' }
    case 'checking':
      return { icon: faSpinner, tone: 'tone-accent', title: 'Verificando', detail: message, isSpinning: true }
    case 'downloading':
      return { icon: faDownload, tone: 'tone-accent', title: 'Baixando', detail: message }
    case 'starting':
      return { icon: faSpinner, tone: 'tone-accent', title: 'Iniciando', detail: message, isSpinning: true }
    case 'hosting':
      return { icon: faServer, tone: 'tone-ok', title: 'Você hospeda', detail: describePlayers(players) }
    case 'remote-host':
      return {
        icon: faServer,
        tone: 'tone-ok',
        title: `${host?.playerName ?? 'Alguém'} hospeda`,
        detail: describePlayers(players)
      }
    case 'saving':
      return { icon: faCloudArrowUp, tone: 'tone-accent', title: 'Enviando o mundo', detail: message }
    case 'stopping':
      return { icon: faSpinner, tone: 'tone-accent', title: 'Parando', detail: message, isSpinning: true }
    case 'error':
      return { icon: faTriangleExclamation, tone: 'tone-error', title: 'Erro', detail: message }
  }
}

export function StatusCard({ status }: { status: SessionStatus }) {
  const view = describeStatus(status)
  const hasAddress = status.host && (status.phase === 'hosting' || status.phase === 'remote-host')
  return (
    <section className="status-card">
      <div className="status-card-body">
        <div className={`status-card-icon ${view.tone}`}>
          <FontAwesomeIcon icon={view.icon} spin={view.isSpinning} />
        </div>
        <h2 className="status-card-title">{view.title}</h2>
        {view.detail && (
          <p className="status-card-detail" title={view.detail}>
            {view.detail}
          </p>
        )}
      </div>
      {hasAddress && <CopyRow label="IP" value={status.host!.radminIp} />}
    </section>
  )
}
