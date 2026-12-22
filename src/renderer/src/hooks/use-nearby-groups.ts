import type { NearbyGroup, StorageKind, StoredRepo } from '../../../shared/contract'
import { storageKindOf } from '../../../shared/storage-account'
import { hostApi } from '../app/glub-glub-host'
import { useAsyncAction } from './use-async-action'
import { useSubscription } from './use-subscription'

const NO_NEARBY_GROUPS: NearbyGroup[] = []

/** The groups announced on the network, and the request to get into one of them. */
export function useNearbyGroups(hasAccountFor: (kind: StorageKind) => boolean) {
  const nearbyGroups = useSubscription(hostApi.onNearbyGroups, NO_NEARBY_GROUPS)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const join = (repo: StoredRepo) => {
    if (hasAccountFor(storageKindOf(repo))) void run(() => hostApi.requestJoin(repo))
  }
  return { nearbyGroups, isBusy, errorMessage, join }
}
