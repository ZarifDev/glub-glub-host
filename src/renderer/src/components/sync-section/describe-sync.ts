import type { SyncStatus } from '../../../../shared/contract'
import { formatTime } from '../../format/format-moment'
import type { Tone } from '../icon-badge/IconBadge'

export interface SyncView {
  label: string
  tone: Tone
  detail?: string
}

export function describeSync(status: SyncStatus): SyncView {
  switch (status.phase) {
    case 'checking':
      return { label: 'Verificando', tone: 'muted' }
    case 'up-to-date':
      return { label: 'Em dia', tone: 'success' }
    case 'downloading':
      return { label: 'Baixando o mundo', tone: 'accent' }
    case 'uploading':
      return { label: 'Enviando o mundo', tone: 'accent' }
    case 'waiting-world-closed':
      return { label: 'Feche o mundo no Minecraft', tone: 'warning', detail: 'Sincroniza ao fechar' }
    case 'waiting-host':
      return { label: 'Aguardando o host', tone: 'muted', detail: 'Sincroniza quando ele parar' }
    case 'retrying':
      return { label: 'Tentando de novo', tone: 'warning', detail: retryDetail(status) }
    case 'conflict-saved':
      return { label: 'Conflito salvo como cópia', tone: 'warning', detail: status.conflictCopy && `Sua versão: ${status.conflictCopy}` }
    case 'disabled':
      return { label: 'Sincronização desligada', tone: 'muted' }
  }
}

function retryDetail({ message, retryAt }: SyncStatus): string | undefined {
  const next = retryAt && `às ${formatTime(retryAt)}`
  return [message, next].filter(Boolean).join(' · ') || undefined
}
