import { useCallback, useEffect, useState } from 'react'
import type { GroupInfo, GroupMember, WorldRepo } from '../../../shared/contract'
import { MS_PER_MINUTE } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'

interface ServerSummary {
  info: GroupInfo
  members: GroupMember[]
}

/**
 * Undefined while loading or when GitHub does not answer, so the card falls back to what the profile knows.
 * Loads again when refreshKey changes, and keeps showing the previous summary meanwhile.
 * A live one also reloads by the minute: nothing tells this PC that an invited friend has come in.
 */
export function useServerSummary({ owner, name }: WorldRepo, refreshKey: string, isLive: boolean): ServerSummary | undefined {
  const [minute, setMinute] = useState(0)
  useEffect(() => {
    if (!isLive) return
    const interval = setInterval(() => setMinute((passed) => passed + 1), MS_PER_MINUTE)
    return () => clearInterval(interval)
  }, [isLive])
  const load = useCallback(async () => {
    const repo = { owner, name }
    const [info, members] = await Promise.all([hostApi.getGroupInfo(repo), hostApi.listMembers(repo)])
    return { info, members }
  }, [owner, name, refreshKey, minute])
  return useLoadedValue(load).value
}
