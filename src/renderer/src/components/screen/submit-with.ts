import type { FormEvent } from 'react'

/** Enter submits a screen without the page being reloaded. */
export const submitWith = (onSubmit?: () => void) => (event: FormEvent): void => {
  event.preventDefault()
  onSubmit?.()
}
