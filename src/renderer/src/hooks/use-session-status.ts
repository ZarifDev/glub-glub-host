import type { SessionStatus } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { useSubscription } from './use-subscription'

const IDLE_STATUS: SessionStatus = { phase: 'idle', players: [] }

export function useSessionStatus(): SessionStatus {
  return useSubscription(hostApi.onStatus, IDLE_STATUS)
}
