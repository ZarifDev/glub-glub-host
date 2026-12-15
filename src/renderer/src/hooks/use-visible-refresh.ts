import { useEffect, useState } from 'react'

export function useVisibleRefresh(intervalMs: number): number {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setRevision((previous) => previous + 1)
    }
    const interval = setInterval(refresh, intervalMs)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [intervalMs])
  return revision
}
