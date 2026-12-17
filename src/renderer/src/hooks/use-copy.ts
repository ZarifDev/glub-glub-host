import { useEffect, useRef, useState } from 'react'
import { describeError, hostApi } from '../app/glub-glub-host'

const COPIED_FEEDBACK_MS = 1500

export function useCopy() {
  const [isCopied, setIsCopied] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timeoutRef.current), [])

  async function copy(text: string): Promise<void> {
    try {
      await hostApi.copyText(text)
    } catch (error) {
      clearTimeout(timeoutRef.current)
      setIsCopied(false)
      setErrorMessage(describeError(error))
      return
    }
    setErrorMessage(undefined)
    setIsCopied(true)
    clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS)
  }

  return { isCopied, errorMessage, copy }
}
