import { useState } from 'react'
import { describeError } from '../app/glub-glub-host'

export function useAsyncAction() {
  const [isBusy, setIsBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()

  /** True when the action went through; a failure stays in the error message. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    setIsBusy(true)
    setErrorMessage(undefined)
    try {
      await action()
      return true
    } catch (error) {
      setErrorMessage(describeError(error))
      return false
    } finally {
      setIsBusy(false)
    }
  }

  const clearError = () => setErrorMessage(undefined)

  return { isBusy, errorMessage, run, clearError }
}
