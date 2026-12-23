import type { ReactNode } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './toggle-row.css'

interface ToggleRowProps {
  label: string
  hint?: string
  /** Secondary text beside the label. */
  note?: ReactNode
  isOn: boolean
  isDisabled?: boolean
  onChange: (isOn: boolean) => void
}

export function ToggleRow({ label, hint, note, isOn, isDisabled, onChange }: ToggleRowProps) {
  return (
    <button
      className="list-row toggle-row"
      type="button"
      title={hint}
      role="switch"
      aria-checked={isOn}
      disabled={isDisabled}
      onMouseDown={skipMouseFocus}
      onClick={() => onChange(!isOn)}
    >
      <span className="toggle-row-label">{label}</span>
      {note}
      <span className="toggle-row-track" data-on={isOn || undefined}>
        <span className="toggle-row-knob" />
      </span>
    </button>
  )
}
