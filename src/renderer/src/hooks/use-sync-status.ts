import type { SyncStatus, WorldRepo } from '../../../shared/contract'
import { CHECKING_SYNC_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { createGroupStatusStore, useGroupStatus } from './use-group-status'

const syncStatuses = createGroupStatusStore<SyncStatus>(hostApi.onSyncStatus)

export function useSyncStatus(repo: WorldRepo): SyncStatus {
  return useGroupStatus(repo, syncStatuses, CHECKING_SYNC_STATUS)
}
