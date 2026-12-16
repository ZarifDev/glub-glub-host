import type { SyncStatus } from '../../../../shared/contract'
import { formatTime } from '../../format/format-moment'

export function describeSyncNotice(status: SyncStatus): string | undefined {
  switch (status.phase) {
    case 'waiting-world-closed':
      return 'Feche o mundo para sincronizar.'
    case 'waiting-host':
      return 'Sincroniza quando o servidor parar.'
    case 'retrying':
      return status.retryAt ? 'Nova tentativa às ' + formatTime(status.retryAt) : 'Sincronização interrompida'
    case 'conflict-saved':
      return status.conflictCopy && 'Sua versão ficou na pasta ' + status.conflictCopy
  }
}
