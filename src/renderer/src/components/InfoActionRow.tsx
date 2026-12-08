import type { ReactNode } from 'react'

interface InfoActionRowProps {
  leading: ReactNode
  label: string
  actionLabel: string
  isDisabled?: boolean
  onAction: () => void
}

export function InfoActionRow({ leading, label, actionLabel, isDisabled, onAction }: InfoActionRowProps) {
  return (
    <div className="row-split">
      <div className="row">
        {leading}
        <span className="row-grow">{label}</span>
      </div>
      <button className="row row-action" disabled={isDisabled} onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  )
}
