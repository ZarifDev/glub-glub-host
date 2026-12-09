import { useEffect, useRef, useState } from 'react'
import type { DeviceLogin } from '../../../../shared/contract'
import { describeError, hostApi } from '../../app/glub-glub-host'

type LoginPhase = 'starting' | 'waiting' | 'stopped'

export function useDeviceLogin(onLoggedIn: () => void) {
  const [phase, setPhase] = useState<LoginPhase>('starting')
  const [deviceLogin, setDeviceLogin] = useState<DeviceLogin>()
  const [errorMessage, setErrorMessage] = useState<string>()
  const isMounted = useRef(false)
  const isCancelled = useRef(false)
  const hasStarted = useRef(false)

  async function start(): Promise<void> {
    isCancelled.current = false
    setErrorMessage(undefined)
    setPhase('starting')
    try {
      const started = await hostApi.startLogin()
      if (!isMounted.current) return
      setDeviceLogin(started)
      setPhase('waiting')
      await hostApi.copyText(started.userCode)
      await hostApi.finishLogin()
      if (isMounted.current) onLoggedIn()
    } catch (error) {
      if (!isMounted.current) return
      setDeviceLogin(undefined)
      setPhase('stopped')
      if (!isCancelled.current) setErrorMessage(describeError(error))
    }
  }

  useEffect(() => {
    isMounted.current = true
    if (!hasStarted.current) {
      hasStarted.current = true
      void start()
    }
    return () => {
      isMounted.current = false
    }
  }, [])

  async function cancel(): Promise<void> {
    isCancelled.current = true
    setDeviceLogin(undefined)
    setPhase('stopped')
    try {
      await hostApi.cancelLogin()
    } catch (error) {
      setErrorMessage(describeError(error))
    }
  }

  return { phase, deviceLogin, errorMessage, start, cancel }
}
