import { useEffect, useState } from 'react'
import { describeError } from '../app/glub-glub-host'

export function useLoadedValue<Value>(load: () => Promise<Value>, isEnabled = true, refreshOnFocus = false) {
  const [value, setValue] = useState<Value>()
  const [errorMessage, setErrorMessage] = useState<string>()

  useEffect(() => {
    if (!isEnabled) return
    let isCurrent = true
    let request = 0
    const refresh = () => {
      const pending = ++request
      load().then(
        (loaded) => {
          if (!isCurrent || pending !== request) return
          setValue(loaded)
          setErrorMessage(undefined)
        },
        (error) => {
          if (isCurrent && pending === request) setErrorMessage(describeError(error))
        }
      )
    }
    refresh()
    if (refreshOnFocus) window.addEventListener('focus', refresh)
    return () => {
      isCurrent = false
      if (refreshOnFocus) window.removeEventListener('focus', refresh)
    }
  }, [load, isEnabled, refreshOnFocus])

  return { value, errorMessage }
}
