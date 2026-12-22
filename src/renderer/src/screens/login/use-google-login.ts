import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

export function useGoogleLogin(onLoggedIn: () => void) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const start = () =>
    run(async () => {
      await hostApi.signInWithGoogle()
      onLoggedIn()
    })
  const cancel = () => hostApi.cancelLogin().catch((error: unknown) => console.warn('Login do Google não cancelado', error))
  return { isWaiting: isBusy, errorMessage, start, cancel }
}
