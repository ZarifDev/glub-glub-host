import { useEffect, useRef, useState } from 'react'

const CONFIRMATION_WINDOW_MS = 4000

export function useConfirmation() {
  const [isArmed, setIsArmed] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timeoutRef.current), [])

  function arm(): void {
    setIsArmed(true)
    clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => setIsArmed(false), CONFIRMATION_WINDOW_MS)
  }

  function disarm(): void {
    clearTimeout(timeoutRef.current)
    setIsArmed(false)
  }

  return { isArmed, arm, disarm }
}
