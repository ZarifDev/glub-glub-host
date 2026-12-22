import { faCircleExclamation } from '@fortawesome/free-solid-svg-icons'
import { useState, type ReactNode } from 'react'
import { StatePanel } from '../state-panel/StatePanel'
import './loaded-content.css'

interface LoadedContentProps<Value> {
  value: Value | undefined
  errorMessage?: string
  children: (value: Value) => ReactNode
}

/** Blank while nothing was read yet; after that the last answer stays, even if reading it again fails. */
export function LoadedContent<Value>({ value, errorMessage, children }: LoadedContentProps<Value>) {
  // What was already read comes in with the screen, so only a later arrival fades in by itself.
  const [isBornLoaded] = useState(value !== undefined)
  if (value !== undefined) return <div key="value" className={isBornLoaded ? 'loaded-content' : 'loaded-content motion-reveal'}>{children(value)}</div>
  if (!errorMessage) return null
  return (
    <div key="error" className="loaded-content motion-reveal">
      <StatePanel icon={faCircleExclamation} tone="danger" title="Não carregou" detail={errorMessage} />
    </div>
  )
}
