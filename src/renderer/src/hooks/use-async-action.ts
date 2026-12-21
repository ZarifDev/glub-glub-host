import { useState } from 'react'
import { describeError } from '../app/glub-glub-host'

export function useAsyncAction() {
  const [isBusy, setIsBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string>()

  async function run(action: () => Promise<void>): Promise<void> {
    setIsBusy(true)
    setErrorMessage(undefined)
    try {
      await action()
    } catch (error) {
      setErrorMessage(describeError(error))
    } finally {
      setIsBusy(false)
    }
  }

  const clearError = () => setErrorMessage(undefined)

  return { isBusy, errorMessage, run, clearError }
}
