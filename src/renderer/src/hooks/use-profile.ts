import { useCallback, useEffect, useRef, useState } from 'react'
import type { LocalProfile } from '../../../shared/contract'
import { describeError, hostApi } from '../app/glub-glub-host'

export function useProfile() {
  const [profile, setProfile] = useState<LocalProfile>()
  const [errorMessage, setErrorMessage] = useState<string>()

  const revision = useRef(0)
  const reload = useCallback(() => {
    const requested = ++revision.current
    hostApi.getProfile().then(
      (loaded) => {
        if (requested !== revision.current) return
        setProfile(loaded)
        setErrorMessage(undefined)
      },
      (error) => {
        if (requested === revision.current) setErrorMessage(describeError(error))
      }
    )
  }, [])

  useEffect(reload, [reload])
  useEffect(() => hostApi.onProfile((current) => {
    revision.current++
    setProfile(current)
    setErrorMessage(undefined)
  }), [])

  return { profile, errorMessage, reload }
}
