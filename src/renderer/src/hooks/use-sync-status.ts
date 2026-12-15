import type { SyncStatus, WorldRepo } from '../../../shared/contract'
import { CHECKING_SYNC_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useGroupStatus } from './use-group-status'

export function useSyncStatus(repo: WorldRepo): SyncStatus {
  return useGroupStatus(repo, hostApi.onSyncStatus, CHECKING_SYNC_STATUS)
}
