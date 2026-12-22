import { startTransition, useEffect, useRef, useState } from 'react'
import type { DeviceLogin } from '../../../../shared/contract'
import { describeError, hostApi } from '../../app/glub-glub-host'

type LoginPhase = 'idle' | 'starting' | 'waiting'

/** The page asks for the code by hand; with the parameter it opens with the code filled in, when GitHub honors it. */
const verificationUrlOf = ({ verificationUri, userCode }: DeviceLogin): string => `${verificationUri}?user_code=${encodeURIComponent(userCode)}`

function openVerificationPage(deviceLogin: DeviceLogin): void {
  hostApi.openExternal(verificationUrlOf(deviceLogin)).catch((error) => console.warn('Página do GitHub não aberta', error))
}

export function useDeviceLogin(onLoggedIn: () => void) {
  const [phase, setPhase] = useState<LoginPhase>('idle')
  const [deviceLogin, setDeviceLogin] = useState<DeviceLogin>()
  const [errorMessage, setErrorMessage] = useState<string>()
  const isMounted = useRef(false)
  const isCancelled = useRef(false)

  async function start(): Promise<void> {
    isCancelled.current = false
    setErrorMessage(undefined)
    setPhase('starting')
    try {
      const started = await hostApi.startLogin()
      if (!isMounted.current) return
      startTransition(() => {
        setDeviceLogin(started)
        setPhase('waiting')
      })
      openVerificationPage(started)
      await hostApi.finishLogin()
      if (isMounted.current) onLoggedIn()
    } catch (error) {
      if (!isMounted.current) return
      startTransition(() => {
        setDeviceLogin(undefined)
        setPhase('idle')
        if (!isCancelled.current) setErrorMessage(describeError(error))
      })
    }
  }

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])

  async function cancel(): Promise<void> {
    isCancelled.current = true
    startTransition(() => {
      setDeviceLogin(undefined)
      setPhase('idle')
    })
    try {
      await hostApi.cancelLogin()
    } catch (error) {
      setErrorMessage(describeError(error))
    }
  }

  const openGitHub = () => deviceLogin && openVerificationPage(deviceLogin)

  return { phase, deviceLogin, errorMessage, start, cancel, openGitHub }
}
