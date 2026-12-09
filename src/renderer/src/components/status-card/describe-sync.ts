import type { SyncStatus } from '../../../../shared/contract'
import { formatTime } from '../../format/format-moment'
import type { Tone } from '../icon-badge/IconBadge'

export interface SyncView {
  label: string
  tone: Tone
  note?: string
}

export function describeSync(status: SyncStatus): SyncView {
  switch (status.phase) {
    case 'checking':
      return { label: 'Verificando', tone: 'muted' }
    case 'up-to-date':
      return { label: 'Em dia', tone: 'success' }
    case 'downloading':
      return { label: 'Baixando', tone: 'accent' }
    case 'uploading':
      return { label: 'Enviando', tone: 'accent' }
    case 'waiting-world-closed':
      return { label: 'Aguardando o Minecraft', tone: 'warning', note: 'Feche o mundo para sincronizar.' }
    case 'waiting-host':
      return { label: 'Servidor ocupado', tone: 'muted', note: 'Sincroniza quando o servidor parar.' }
    case 'retrying':
      return { label: 'Sem conexão', tone: 'warning', note: retryNote(status) }
    case 'conflict-saved':
      return { label: 'Conflito', tone: 'danger', note: status.conflictCopy && `Sua versão ficou na pasta ${status.conflictCopy}.` }
    case 'disabled':
      return { label: 'Desligada', tone: 'muted' }
  }
}

function retryNote({ message, retryAt }: SyncStatus): string | undefined {
  const next = retryAt && `Tenta de novo às ${formatTime(retryAt)}`
  return [message, next].filter(Boolean).join(' · ') || undefined
}
