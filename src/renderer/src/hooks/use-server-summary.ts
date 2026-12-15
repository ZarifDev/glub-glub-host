import { useCallback, useEffect, useState } from 'react'
import type { GroupInfo, GroupMember, WorldRepo } from '../../../shared/contract'
import { MS_PER_MINUTE } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'
import { useSubscription } from './use-subscription'

interface ServerSummary {
  info?: GroupInfo
  members?: GroupMember[]
}

export function useServerSummary({ owner, name }: WorldRepo, pictureKey: string, isLive: boolean): ServerSummary {
  const [minute, setMinute] = useState(0)
  const presence = useSubscription(hostApi.onPresence, '')
  useEffect(() => {
    if (!isLive) return
    const interval = setInterval(() => {
      if (!document.hidden) setMinute((passed) => passed + 1)
    }, MS_PER_MINUTE)
    return () => clearInterval(interval)
  }, [isLive])
  const loadGroup = useCallback(() => hostApi.getGroupInfo({ owner, name }), [owner, name, minute, isLive])
  const loadMembers = useCallback(() => hostApi.listMembers({ owner, name }), [owner, name, minute, isLive, pictureKey, presence])
  return { info: useLoadedValue(loadGroup).value, members: useLoadedValue(loadMembers).value }
}
