import { useCallback } from 'react'
import type { GroupInfo, GroupMember, WorldRepo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'

interface ServerSummary {
  info: GroupInfo
  members: GroupMember[]
}

/**
 * Undefined while loading or when GitHub does not answer, so the card falls back to what the profile knows.
 * Loads again when refreshKey changes, and keeps showing the previous summary meanwhile.
 */
export function useServerSummary({ owner, name }: WorldRepo, refreshKey: string): ServerSummary | undefined {
  const load = useCallback(async () => {
    const repo = { owner, name }
    const [info, members] = await Promise.all([hostApi.getGroupInfo(repo), hostApi.listMembers(repo)])
    return { info, members }
  }, [owner, name, refreshKey])
  return useLoadedValue(load).value
}
