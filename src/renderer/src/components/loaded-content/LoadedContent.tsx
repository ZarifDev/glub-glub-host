import { faCircleExclamation } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import { StatePanel } from '../state-panel/StatePanel'
import './loaded-content.css'

interface LoadedContentProps<Value> {
  value: Value | undefined
  errorMessage?: string
  children: (value: Value) => ReactNode
}

/** Blank while nothing was read yet; after that the last answer stays, even if reading it again fails. */
export function LoadedContent<Value>({ value, errorMessage, children }: LoadedContentProps<Value>) {
  if (value !== undefined) return <div key="value" className="loaded-content">{children(value)}</div>
  if (!errorMessage) return null
  return (
    <div key="error" className="loaded-content">
      <StatePanel icon={faCircleExclamation} tone="danger" title="Não carregou" detail={errorMessage} />
    </div>
  )
}
