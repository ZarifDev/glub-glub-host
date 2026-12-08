import type { SessionStatus } from '../../../shared/contract'
import { mineServer } from '../mine-server'
import { useSubscription } from './use-subscription'

const IDLE_STATUS: SessionStatus = { phase: 'idle', players: [] }

export function useSessionStatus(): SessionStatus {
  return useSubscription(mineServer.onStatus, IDLE_STATUS)
}
