import { useCallback, useEffect, useState } from 'react'
import type { CheckItem, SessionPhase } from '../../../shared/contract'
import { describeError, hostApi } from '../app/glub-glub-host'

const CHECK_INTERVAL_MS = 30_000

export function useChecks(phase?: SessionPhase) {
  const [checks, setChecks] = useState<CheckItem[]>([])
  const [errorMessage, setErrorMessage] = useState<string>()

  const refresh = useCallback(() => {
    hostApi.runChecks().then(
      (items) => {
        setChecks(items)
        setErrorMessage(undefined)
      },
      (error) => setErrorMessage(describeError(error))
    )
  }, [])

  useEffect(refresh, [phase, refresh])
  useEffect(() => {
    const interval = setInterval(refresh, CHECK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [refresh])

  return { checks, errorMessage, refresh }
}
