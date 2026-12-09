import type { SyncStatus } from '../../../shared/contract'
import { CHECKING_SYNC_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useSubscription } from './use-subscription'

export function useSyncStatus(): SyncStatus {
  return useSubscription(hostApi.onSyncStatus, CHECKING_SYNC_STATUS)
}
