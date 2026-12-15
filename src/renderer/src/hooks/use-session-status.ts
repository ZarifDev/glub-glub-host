import type { GroupActivity, SessionStatus, WorldRepo } from '../../../shared/contract'
import { LOOKING_SESSION_STATUS } from '../../../shared/initial-states'
import { isSameRepo } from '../../../shared/world-repo'
import { hostApi } from '../app/glub-glub-host'
import { useGroupStatus } from './use-group-status'
import { useSubscription } from './use-subscription'

const NO_GROUP_ACTIVITY: GroupActivity[] = []

export function useSessionStatus(repo: WorldRepo): SessionStatus {
  const status = useGroupStatus(repo, hostApi.onStatus, LOOKING_SESSION_STATUS)
  const groups = useSubscription(hostApi.onGroupActivity, NO_GROUP_ACTIVITY)
  if (status.phase !== 'remote-host') return status
  const advertisedActivity = groups.find((group) => isSameRepo(group.repo, repo))?.activity
  return advertisedActivity ? { ...status, advertisedActivity } : status
}
