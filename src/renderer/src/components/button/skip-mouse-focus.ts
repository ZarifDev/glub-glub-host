import type { MouseEvent } from 'react'

/** A clicked button that kept focus would fire again on Space or Enter, as when scrolling with the keyboard. */
export const skipMouseFocus = (event: MouseEvent): void => event.preventDefault()
