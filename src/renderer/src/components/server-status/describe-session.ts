import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faCloudArrowUp,
  faDownload,
  faServer,
  faSpinner,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons'
import type { HostLock, SessionStatus } from '../../../../shared/contract'
import { isUploadLock } from '../../../../shared/host-lock'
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
  if (status.isLookingForHost) {
    if (status.lastKnownAvailability === 'open') return { icon: faServer, tone: 'success', title: 'Servidor aberto' }
    const title = status.lastKnownAvailability === 'closed' ? STOPPED_TITLE : 'Servidor'
    return { icon: faServer, tone: 'muted', title }
  }
  switch (phase) {
    case 'idle':
      return { icon: faServer, tone: 'muted', title: STOPPED_TITLE, detail: message }
    case 'checking':
      return { icon: faSpinner, tone: 'accent', title: 'Verificando', detail: message, isSpinning: true }
    case 'downloading':
      return { icon: faDownload, tone: 'accent', title: 'Baixando', detail: message }
    case 'starting':
      return { icon: faSpinner, tone: 'accent', title: 'Abrindo servidor', detail: message, isSpinning: true }
    case 'hosting':
      return { icon: faServer, tone: 'success', title: 'Servidor aberto', detail: joinDetails('Entre pelo Multijogador', sinceLabel(host)), address: host?.radminIp }
    case 'remote-host':
      return describeRemoteHost(status)
    case 'saving':
      return { icon: faCloudArrowUp, tone: 'accent', title: 'Salvando', detail: message }
    case 'stopping':
      return { icon: faSpinner, tone: 'accent', title: 'Parando', detail: message, isSpinning: true }
    case 'error':
      return { icon: faTriangleExclamation, tone: 'danger', title: STOPPED_TITLE, detail: message }
  }
}

function describeRemoteHost({ host, players, isHostReachable, isHostStarting }: SessionStatus): SessionView {
  const hostName = host?.playerName ?? 'outro jogador'
  if (host && isUploadLock(host)) return { icon: faCloudArrowUp, tone: 'accent', title: 'Enviando', detail: `${hostName} está enviando o mundo` }
  if (isHostStarting) return { icon: faSpinner, tone: 'accent', title: 'Abrindo servidor', detail: `${hostName} está abrindo o servidor`, isSpinning: true }
  const serverOf = `Servidor de ${hostName}`
  const address = host?.radminIp
  if (isHostReachable === false) {
    return { icon: faTriangleExclamation, tone: 'warning', title: 'Sem resposta', detail: serverOf, address }
  }
  return { icon: faServer, tone: 'success', title: 'Servidor aberto', detail: joinDetails(serverOf, `${players.length} online`, sinceLabel(host)), address }
}
