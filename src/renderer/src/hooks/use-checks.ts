import { startTransition, useCallback, useEffect, useState } from 'react'
import type { CheckItem } from '../../../shared/contract'
import { hostApi } from '../app/glub-glub-host'

const CHECK_INTERVAL_MS = 30_000

export function useChecks() {
  const [checks, setChecks] = useState<CheckItem[]>([])

  const refresh = useCallback(() => {
    hostApi.runChecks().then((found) => startTransition(() => setChecks(found)), (error: unknown) => console.warn('Verificações não feitas', error))
  }, [])

  useEffect(() => {
    refresh()
    const interval = setInterval(refresh, CHECK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [refresh])

  return { checks, refresh }
}
