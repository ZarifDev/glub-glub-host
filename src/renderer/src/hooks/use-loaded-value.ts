import { useEffect, useState, useSyncExternalStore } from 'react'
import { describeError } from '../app/glub-glub-host'
import { readCached, subscribeCache, writeCached } from './loaded-cache'

interface LoadOptions {
  isEnabled?: boolean
  refreshOnFocus?: boolean
  /** With a key, the last answer is kept and shown the next time, while it is read again. */
  cacheKey?: string
}

export function useLoadedValue<Value>(load: () => Promise<Value>, { isEnabled = true, refreshOnFocus = false, cacheKey }: LoadOptions = {}) {
  const readOwnKey = () => readCached<Value>(cacheKey)
  const cached = useSyncExternalStore(subscribeCache, readOwnKey, readOwnKey)
  const [loaded, setLoaded] = useState<Value>()
  const [errorMessage, setErrorMessage] = useState<string>()
  const value = cacheKey === undefined ? loaded : cached

  useEffect(() => {
    if (!isEnabled) return
    let isCurrent = true
    let request = 0
    const refresh = () => {
      const pending = ++request
      load().then(
        (answer) => {
          if (pending !== request) return
          // Kept even after the screen was left, so the next visit opens with it.
          if (cacheKey) writeCached(cacheKey, answer)
          if (!isCurrent) return
          setLoaded(() => answer)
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
  }, [load, isEnabled, refreshOnFocus, cacheKey])

  return { value, errorMessage }
}
