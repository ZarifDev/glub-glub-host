import type { SessionStatus } from '../../../shared/contract'
import { IDLE_SESSION_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useSubscription } from './use-subscription'

export function useSessionStatus(): SessionStatus {
  return useSubscription(hostApi.onStatus, IDLE_SESSION_STATUS)
}
