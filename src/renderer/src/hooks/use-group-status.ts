import { useLayoutEffect, useState } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import { isSameRepo } from '../../../shared/world-repo'

export function useGroupStatus<Status extends { repo?: WorldRepo }>(
  repo: WorldRepo,
  subscribe: (listener: (status: Status) => void) => () => void,
  initialStatus: Status
): Status {
  const { owner, name } = repo
  const [status, setStatus] = useState(initialStatus)
  useLayoutEffect(() => subscribe((next) => {
    if (next.repo && isSameRepo(next.repo, { owner, name })) setStatus(next)
  }), [owner, name, subscribe])
  return status.repo && isSameRepo(status.repo, repo) ? status : initialStatus
}
