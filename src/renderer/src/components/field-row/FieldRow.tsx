import type { ReactNode } from 'react'
import './field-row.css'

interface FieldRowProps {
  label: string
  hint?: string
  leading?: ReactNode
  note?: ReactNode
  children: ReactNode
}

export function FieldRow({ label, hint, leading, note, children }: FieldRowProps) {
  return (
    <label className="field-row" title={hint}>
      <span className="field-row-label">
        {leading}
        <span className="field-row-name">{label}</span>
        {note}
      </span>
      <span className="field-row-control">{children}</span>
    </label>
  )
}
