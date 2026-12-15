import type { SessionStatus, WorldRepo } from '../../../shared/contract'
import { LOOKING_SESSION_STATUS } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useGroupStatus } from './use-group-status'

export function useSessionStatus(repo: WorldRepo): SessionStatus {
  return useGroupStatus(repo, hostApi.onStatus, LOOKING_SESSION_STATUS)
}
