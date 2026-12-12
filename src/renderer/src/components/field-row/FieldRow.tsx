import type { ReactNode } from 'react'
import './field-row.css'

interface FieldRowProps {
  label?: string
  children: ReactNode
}

export function FieldRow({ label, children }: FieldRowProps) {
  return (
    <label className="field-row">
      {label && <span className="field-row-label">{label}</span>}
      <span className="field-row-control">{children}</span>
    </label>
  )
}
