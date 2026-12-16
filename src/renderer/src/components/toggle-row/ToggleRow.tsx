import { skipMouseFocus } from '../button/skip-mouse-focus'
import './toggle-row.css'

interface ToggleRowProps {
  label: string
  isOn: boolean
  isDisabled?: boolean
  onChange: (isOn: boolean) => void
}

export function ToggleRow({ label, isOn, isDisabled, onChange }: ToggleRowProps) {
  return (
    <button
      className="list-row toggle-row"
      type="button"
      role="switch"
      aria-checked={isOn}
      disabled={isDisabled}
      onMouseDown={skipMouseFocus}
      onClick={() => onChange(!isOn)}
    >
      <span className="toggle-row-label">{label}</span>
      <span className="toggle-row-track" data-on={isOn || undefined}>
        <span className="toggle-row-knob" />
      </span>
    </button>
  )
}
