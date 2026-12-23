import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { LocalProfile } from '../../../shared/contract'
import { describeError, hostApi } from '../app/glub-glub-host'

export function useProfile() {
  const [profile, setProfile] = useState<LocalProfile>()
  const [errorMessage, setErrorMessage] = useState<string>()

  // A new profile may open another screen.
  const show = (current: LocalProfile) =>
    startTransition(() => {
      setProfile(current)
      setErrorMessage(undefined)
    })
  const revision = useRef(0)
  /** Answers with why it could not be read, for who has to say it. */
  const reload = useCallback((): Promise<string | undefined> => {
    const requested = ++revision.current
    return hostApi.getProfile().then(
      (loaded) => {
        if (requested === revision.current) show(loaded)
        return undefined
      },
      (error) => {
        const message = describeError(error)
        if (requested === revision.current) setErrorMessage(message)
        return message
      }
    )
  }, [])

  useEffect(() => void reload(), [reload])
  useEffect(() => hostApi.onProfile((current) => {
    revision.current++
    show(current)
  }), [])

  return { profile, errorMessage, reload }
}
