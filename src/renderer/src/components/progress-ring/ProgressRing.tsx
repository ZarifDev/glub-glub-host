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
  const progress = fraction !== undefined && Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : undefined
  const isIndeterminate = isActive && progress === undefined
  return (
    <div
      className="progress-ring"
      role={isActive ? 'progressbar' : undefined}
      aria-valuenow={isActive && progress !== undefined ? Math.round(progress * 100) : undefined}
      data-active={isActive || undefined}
      style={progress === undefined ? undefined : ({ '--ring-fraction': progress } as CSSProperties)}
    >
      {children}
      {isActive && (
        <svg className="progress-ring-graphic" data-indeterminate={isIndeterminate || undefined} aria-hidden="true" fill="none">
          <circle className="progress-ring-track" cx="50%" cy="50%" />
          <circle className="progress-ring-fill" cx="50%" cy="50%" pathLength={1} data-empty={progress === 0 || undefined} />
        </svg>
      )}
    </div>
  )
}
