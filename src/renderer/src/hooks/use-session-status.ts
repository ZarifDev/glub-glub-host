import type { SessionStatus } from '../../../shared/contract'
import { LOOKING_SESSION_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useSubscription } from './use-subscription'

export function useSessionStatus(): SessionStatus {
  return useSubscription(hostApi.onStatus, LOOKING_SESSION_STATUS)
}
