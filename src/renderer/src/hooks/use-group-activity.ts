import { useCallback } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import type { ServerActivity } from '../../../shared/session-phases'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'

export function useGroupActivity({ owner, name }: WorldRepo, isEnabled: boolean, refresh: number, observed?: ServerActivity) {
  const load = useCallback(async (): Promise<ServerActivity> => {
    try {
      return await hostApi.getGroupActivity({ owner, name })
    } catch (error) {
      console.warn('Atividade do servidor não lida', error)
      return 'unreachable'
    }
  }, [owner, name, refresh, observed])
  return useLoadedValue(load, { isEnabled }).value
}
