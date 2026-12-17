import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faCloudArrowUp,
  faDownload,
  faFloppyDisk,
  faServer,
  faSpinner,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons'
import type { HostLock, SessionStatus } from '../../../../shared/contract'
import { describeRemoteActivity, isHostStatusPending } from '../../../../shared/session-phases'
import { formatTime } from '../../format/format-moment'
import type { Tone } from '../icon-badge/IconBadge'

export interface SessionView {
  icon: IconDefinition
  tone: Tone
  title: string
  detail?: string
  isSpinning?: boolean
  address?: string
}

const STOPPED_TITLE = 'Servidor parado'

const sinceLabel = (host?: HostLock): string | undefined => (host?.startedAt ? `desde ${formatTime(host.startedAt)}` : undefined)
const joinDetails = (...parts: (string | undefined)[]): string => parts.filter(Boolean).join(' · ')

export function describeSession(status: SessionStatus): SessionView {
  const { phase, message, host } = status
  if (isHostStatusPending(status)) {
    if (status.isHostStatusUnavailable) {
      const detail = status.lastKnownAvailability === 'open' ? 'Último estado: aberto' :
        status.lastKnownAvailability === 'closed' ? 'Último estado: parado' : undefined
      return { icon: faTriangleExclamation, tone: 'warning', title: 'Consulta indisponível', detail }
    }
    if (phase === 'remote-host') return describeRemoteHost(status)
    if (phase !== 'error') {
      if (status.lastKnownAvailability === 'open') return { icon: faServer, tone: 'success', title: 'Servidor aberto' }
      if (status.lastKnownAvailability === 'closed') return { icon: faServer, tone: 'muted', title: STOPPED_TITLE }
      return { icon: faSpinner, tone: 'accent', title: 'Buscando servidor', isSpinning: true }
    }
  }
  switch (phase) {
    case 'idle':
      return { icon: faServer, tone: 'muted', title: STOPPED_TITLE, detail: message }
    case 'checking':
      return { icon: faSpinner, tone: 'accent', title: 'Preparando o servidor', detail: message, isSpinning: true }
    case 'downloading':
      return { icon: faDownload, tone: 'accent', title: 'Baixando', detail: message }
    case 'starting':
      return { icon: faSpinner, tone: 'accent', title: 'Abrindo servidor', detail: message, isSpinning: true }
    case 'hosting':
      return { icon: faServer, tone: 'success', title: 'Servidor aberto', detail: joinDetails(host?.playerName && `Aberto por ${host.playerName}`, sinceLabel(host)), address: host?.radminIp }
    case 'remote-host':
      return describeRemoteHost(status)
    case 'saving':
      return { icon: status.isBackingUp ? faFloppyDisk : faCloudArrowUp, tone: 'accent', title: 'Salvando', detail: message }
    case 'stopping':
      return { icon: faSpinner, tone: 'accent', title: 'Parando', detail: message, isSpinning: true }
    case 'error':
      return { icon: faTriangleExclamation, tone: 'danger', title: STOPPED_TITLE, detail: message }
  }
}

function describeRemoteHost(status: SessionStatus): SessionView {
  const { host, players } = status
  const hostName = host?.playerName ?? 'outro jogador'
  const activity = describeRemoteActivity(status)
  if (activity === 'transferring') return { icon: faCloudArrowUp, tone: 'accent', title: 'Enviando', detail: host && `${hostName} está enviando o mundo` }
  if (activity === 'stopping') return { icon: faSpinner, tone: 'danger', title: 'Parando', isSpinning: true }
  if (activity === 'starting') return { icon: faSpinner, tone: 'accent', title: 'Abrindo servidor', detail: `${hostName} está abrindo o servidor`, isSpinning: true }
  const serverOf = host ? `Servidor de ${hostName}` : undefined
  const address = host?.radminIp
  if (activity === 'unreachable') {
    return { icon: faTriangleExclamation, tone: 'warning', title: 'Sem resposta', detail: serverOf, address }
  }
  return { icon: faServer, tone: 'success', title: 'Servidor aberto', detail: joinDetails(serverOf, `${players.length} online`, sinceLabel(host)), address }
}
