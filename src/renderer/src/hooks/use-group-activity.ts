import { useCallback, useEffect, useState } from 'react'
import type { WorldRepo } from '../../../shared/contract'
import { MS_PER_MINUTE } from '../../../shared/initial-states'
import { hostApi } from '../app/glub-glub-host'
import { useLoadedValue } from './use-loaded-value'

export function useGroupActivity({ owner, name }: WorldRepo, isEnabled: boolean) {
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    if (!isEnabled) return
    const refreshActivity = () => {
      if (!document.hidden) setRefresh((previous) => previous + 1)
    }
    const interval = setInterval(refreshActivity, MS_PER_MINUTE)
    document.addEventListener('visibilitychange', refreshActivity)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshActivity)
    }
  }, [isEnabled])

  const load = useCallback(() => hostApi.getGroupActivity({ owner, name }), [owner, name, refresh])
  return useLoadedValue(load, isEnabled).value
}
