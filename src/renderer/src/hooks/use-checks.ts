import { useCallback, useEffect, useState } from 'react'
import type { CheckItem, SessionPhase } from '../../../shared/contract'
import { mineServer } from '../mine-server'

export function useChecks(phase: SessionPhase): CheckItem[] {
  const [checks, setChecks] = useState<CheckItem[]>([])

  const refresh = useCallback(() => {
    mineServer.runChecks().then(setChecks, console.error)
  }, [])

  useEffect(refresh, [phase, refresh])
  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  return checks
}
