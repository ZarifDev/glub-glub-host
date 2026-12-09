import { faCircleExclamation, faSpinner } from '@fortawesome/free-solid-svg-icons'
import type { ReactNode } from 'react'
import { StatePanel } from '../state-panel/StatePanel'

interface LoadedContentProps<Value> {
  value: Value | undefined
  errorMessage?: string
  children: (value: Value) => ReactNode
}

export function LoadedContent<Value>({ value, errorMessage, children }: LoadedContentProps<Value>) {
  if (errorMessage) return <StatePanel icon={faCircleExclamation} tone="danger" title="Não carregou" detail={errorMessage} />
  if (value === undefined) return <StatePanel icon={faSpinner} tone="muted" title="Carregando" isSpinning />
  return <>{children(value)}</>
}
