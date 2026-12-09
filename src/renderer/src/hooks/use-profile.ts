import { useCallback, useEffect, useState } from 'react'
import type { LocalProfile } from '../../../shared/contract'
import { describeError, hostApi } from '../app/glub-glub-host'

export function useProfile() {
  const [profile, setProfile] = useState<LocalProfile>()
  const [errorMessage, setErrorMessage] = useState<string>()

  const reload = useCallback(() => {
    hostApi.getProfile().then(
      (loaded) => {
        setProfile(loaded)
        setErrorMessage(undefined)
      },
      (error) => setErrorMessage(describeError(error))
    )
  }, [])

  useEffect(reload, [reload])
  useEffect(() => hostApi.onProfile(setProfile), [])

  return { profile, errorMessage, reload }
}
