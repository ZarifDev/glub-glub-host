import { useCallback } from 'react'
import type { GroupInfo, GroupMember, WorldRepo } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'
import { membersKey } from './cache-keys'
import { useGroupInfo } from './use-group-info'
import { useLoadedValue } from './use-loaded-value'
import { useSubscription } from './use-subscription'

interface ServerSummary {
  info?: GroupInfo
  members?: GroupMember[]
}

export function useServerSummary({ owner, name }: WorldRepo, accountLogin: string, pictureKey: string, refresh: number): ServerSummary {
  const presence = useSubscription(hostApi.onPresence, '')
  const { info } = useGroupInfo({ owner, name }, accountLogin, refresh)
  const loadMembers = useCallback(() => hostApi.listMembers({ owner, name }), [owner, name, refresh, pictureKey, presence])
  return { info, members: useLoadedValue(loadMembers, { cacheKey: membersKey({ owner, name }) }).value }
}
