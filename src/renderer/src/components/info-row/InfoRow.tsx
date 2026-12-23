import type { ReactNode } from 'react'
import './info-row.css'

interface InfoRowProps {
  label: ReactNode
  value?: string
  leading?: ReactNode
}

export function InfoRow({ label, value, leading }: InfoRowProps) {
  return (
    <div className="list-row info-row" data-has-leading={leading ? '' : undefined}>
      {leading}
      <span className="info-row-label" data-grows={value === undefined ? '' : undefined}>
        {label}
      </span>
      {value !== undefined && <span className="info-row-value">{value}</span>}
    </div>
  )
}
