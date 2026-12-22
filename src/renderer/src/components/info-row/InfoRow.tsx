import type { ReactNode } from 'react'
import type { Tone } from '../icon-badge/IconBadge'
import './info-row.css'

interface InfoRowProps {
  label: string
  value?: string
  valueTone?: Tone
  leading?: ReactNode
  /** Buttons at the end of the row. */
  children?: ReactNode
}

export function InfoRow({ label, value, valueTone, leading, children }: InfoRowProps) {
  return (
    <div className="list-row info-row" data-has-leading={leading ? '' : undefined}>
      {leading}
      <span className="info-row-label" data-grows={value === undefined ? '' : undefined}>
        {label}
      </span>
      {value !== undefined && <span className={`info-row-value${valueTone ? ` tone-${valueTone}` : ''}`}>{value}</span>}
      {children}
    </div>
  )
}
