import { useEffect, useState } from 'react'
import { describeError } from '../app/glub-glub-host'

export function useLoadedValue<Value>(load: () => Promise<Value>, isEnabled = true, initialValue?: Value) {
  const [value, setValue] = useState(initialValue)
  const [errorMessage, setErrorMessage] = useState<string>()

  useEffect(() => {
    if (!isEnabled) return
    let isCurrent = true
    load().then(
      (loaded) => isCurrent && setValue(loaded),
      (error) => isCurrent && setErrorMessage(describeError(error))
    )
    return () => {
      isCurrent = false
    }
  }, [load, isEnabled])

  return { value, errorMessage }
}
