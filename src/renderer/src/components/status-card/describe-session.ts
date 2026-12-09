import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faCloudArrowUp,
  faDownload,
  faServer,
  faSpinner,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons'
import type { SessionStatus } from '../../../../shared/contract'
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

export function describeSession(status: SessionStatus): SessionView {
  const { phase, message, host } = status
  switch (phase) {
    case 'idle':
      return { icon: faServer, tone: 'muted', title: STOPPED_TITLE, detail: 'Clique em Jogar' }
    case 'checking':
      return { icon: faSpinner, tone: 'accent', title: 'Verificando…', detail: message, isSpinning: true }
    case 'downloading':
      return { icon: faDownload, tone: 'accent', title: 'Baixando…', detail: message }
    case 'starting':
      return { icon: faSpinner, tone: 'accent', title: 'Abrindo o servidor…', detail: message, isSpinning: true }
    case 'hosting':
      return { icon: faServer, tone: 'success', title: 'Servidor aberto', detail: 'Cole em Multijogador', address: host?.radminIp }
    case 'remote-host':
      return describeRemoteHost(status)
    case 'saving':
      return { icon: faCloudArrowUp, tone: 'accent', title: 'Salvando o mundo…', detail: message }
    case 'stopping':
      return { icon: faSpinner, tone: 'accent', title: 'Parando…', detail: message, isSpinning: true }
    case 'error':
      return { icon: faTriangleExclamation, tone: 'danger', title: STOPPED_TITLE, detail: message }
  }
}

function describeRemoteHost({ host, players, isHostReachable }: SessionStatus): SessionView {
  const title = `Servidor de ${host?.playerName ?? 'outro jogador'}`
  const address = host?.radminIp
  if (isHostReachable === false) {
    return { icon: faTriangleExclamation, tone: 'warning', title: 'Sem resposta', detail: title, address }
  }
  return { icon: faServer, tone: 'success', title, detail: `${players.length} online`, address }
}
