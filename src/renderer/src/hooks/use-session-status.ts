import type { GroupActivity, SessionStatus, WorldRepo } from '../../../shared/contract'
import { LOOKING_SESSION_STATUS } from '../../../shared/initial-states'
import { isSameRepo } from '../../../shared/world-repo'
import { hostApi } from '../app/glub-glub-host'
import { createGroupStatusStore, useGroupStatus } from './use-group-status'
import { useSubscription } from './use-subscription'

const NO_GROUP_ACTIVITY: GroupActivity[] = []
const sessionStatuses = createGroupStatusStore<SessionStatus>(hostApi.onStatus)

export function useSessionStatus(repo: WorldRepo): SessionStatus {
  const status = useSessionSnapshot(repo)
  const groups = useSubscription(hostApi.onGroupActivity, NO_GROUP_ACTIVITY)
  return withAnnouncedActivity(status, groups.find((group) => isSameRepo(group.repo, repo)))
}

export function useSessionSnapshot(repo: WorldRepo): SessionStatus {
  return useGroupStatus(repo, sessionStatuses, LOOKING_SESSION_STATUS)
}

export function withAnnouncedActivity(status: SessionStatus, observed?: GroupActivity): SessionStatus {
  const advertisedActivity = observed?.activity
  if (!advertisedActivity || (status.host && observed.hostLogin &&
    status.host.login.toLowerCase() !== observed.hostLogin.toLowerCase())) return status
  if (status.phase === 'remote-host') return { ...status, advertisedActivity }
  if (status.phase === 'idle' && !status.isHostStatusUnavailable) {
    return { ...status, phase: 'remote-host', advertisedActivity, lastKnownAvailability: 'open', isLookingForHost: true }
  }
  return status
}
