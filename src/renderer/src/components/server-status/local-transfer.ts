import type { SessionStatus, SyncStatus } from '../../../../shared/contract'

export function describeLocalTransfer({ phase, isBackingUp }: Pick<SessionStatus, 'phase' | 'isBackingUp'>, sync: SyncStatus) {
  if (phase === 'downloading') return { source: 'session', label: 'Baixando', cancelLabel: 'Cancelar download' } as const
  if (phase === 'saving' && !isBackingUp) return { source: 'session', label: 'Enviando', cancelLabel: 'Cancelar envio' } as const
  if ((phase !== 'idle' && phase !== 'error') || sync.isRefreshing) return undefined
  if (sync.phase === 'downloading') return { source: 'sync', label: 'Baixando o mundo', cancelLabel: 'Cancelar download' } as const
  if (sync.phase === 'uploading') return { source: 'sync', label: 'Enviando o mundo', cancelLabel: 'Cancelar envio' } as const
  return undefined
}
