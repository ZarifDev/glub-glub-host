import { startTransition, useState } from 'react'
import { describeError, hostApi } from '../../app/glub-glub-host'

export function useGoogleLogin(onLoggedIn: () => void) {
  const [isWaiting, setIsWaiting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()

  // Once signed in it goes on waiting until the next screen comes, or the choice of account would flash in between.
  async function start(): Promise<void> {
    startTransition(() => {
      setIsWaiting(true)
      setErrorMessage(undefined)
    })
    try {
      await hostApi.signInWithGoogle()
      onLoggedIn()
    } catch (error) {
      startTransition(() => {
        setIsWaiting(false)
        setErrorMessage(describeError(error))
      })
    }
  }
  const cancel = () => hostApi.cancelLogin().catch((error: unknown) => console.warn('Login do Google não cancelado', error))
  return { isWaiting, errorMessage, start, cancel }
}
