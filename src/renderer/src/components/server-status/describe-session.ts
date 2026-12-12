import type { HostLock, SessionStatus } from '../../../../shared/contract'
import { isUploadLock } from '../../../../shared/host-lock'
import { formatTime } from '../../format/format-moment'
import type { Tone } from '../icon-badge/IconBadge'

export interface SessionView {
  tone: Tone
  title: string
  detail?: string
  address?: string
}

const STOPPED_TITLE = 'Servidor parado'

const sinceLabel = (host?: HostLock): string | undefined => (host?.startedAt ? `desde ${formatTime(host.startedAt)}` : undefined)
const joinDetails = (...parts: (string | undefined)[]): string => parts.filter(Boolean).join(' · ')

export function describeSession(status: SessionStatus): SessionView {
  const { phase, message, host } = status
  switch (phase) {
    case 'idle':
      return { tone: 'muted', title: STOPPED_TITLE }
    case 'checking':
      return { tone: 'accent', title: 'Verificando', detail: message }
    case 'downloading':
      return { tone: 'accent', title: 'Baixando', detail: message }
    case 'starting':
      return { tone: 'accent', title: 'Abrindo servidor', detail: message }
    case 'hosting':
      return { tone: 'success', title: 'Servidor aberto', detail: joinDetails('Entre pelo Multijogador', sinceLabel(host)), address: host?.radminIp }
    case 'remote-host':
      return describeRemoteHost(status)
    case 'saving':
      return { tone: 'accent', title: 'Salvando', detail: message }
    case 'stopping':
      return { tone: 'accent', title: 'Parando', detail: message }
    case 'error':
      return { tone: 'danger', title: STOPPED_TITLE, detail: message }
  }
}

function describeRemoteHost({ host, players, isHostReachable, isHostStarting }: SessionStatus): SessionView {
  const hostName = host?.playerName ?? 'outro jogador'
  if (host && isUploadLock(host)) return { tone: 'accent', title: 'Enviando', detail: `${hostName} está enviando o mundo` }
  if (isHostStarting) return { tone: 'accent', title: 'Abrindo servidor', detail: `${hostName} está abrindo o servidor` }
  const serverOf = `Servidor de ${hostName}`
  const address = host?.radminIp
  if (isHostReachable === false) {
    return { tone: 'warning', title: 'Sem resposta', detail: serverOf, address }
  }
  return { tone: 'success', title: 'Servidor aberto', detail: joinDetails(serverOf, `${players.length} online`, sinceLabel(host)), address }
}
