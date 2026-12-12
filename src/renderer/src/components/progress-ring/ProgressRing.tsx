import type { CSSProperties, ReactNode } from 'react'
import './progress-ring.css'

interface ProgressRingProps {
  isActive: boolean
  /** From 0 to 1; without it the ring just keeps turning. */
  fraction?: number
  children: ReactNode
}

/** Turns the outline of what it wraps into a progress bar. */
export function ProgressRing({ isActive, fraction, children }: ProgressRingProps) {
  const isIndeterminate = isActive && fraction === undefined
  return (
    <div
      className="progress-ring"
      role={isActive ? 'progressbar' : undefined}
      aria-valuenow={fraction === undefined ? undefined : Math.round(fraction * 100)}
      data-active={isActive || undefined}
      data-indeterminate={isIndeterminate || undefined}
      style={fraction === undefined ? undefined : ({ '--ring-fraction': fraction } as CSSProperties)}
    >
      {children}
    </div>
  )
}
