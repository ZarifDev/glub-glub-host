import { faArrowsUpDown } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useRef, useState } from 'react'

const PIXELS_PER_STEP = 4
const FAST_STEP = 10

interface GlowNumberFieldProps {
  label: string
  value: number
  unit: string
  step: number
  min?: number
  max?: number
  disabledReason?: string
  onChange: (value: number) => void
}

export function GlowNumberField({ label, value, unit, step, min, max, disabledReason, onChange }: GlowNumberFieldProps) {
  const [draft, setDraft] = useState<string>()
  const drag = useRef<{ y: number; value: number; step: number } | undefined>(undefined)

  return (
    <span className="glow-number-field">
      <input
        type="number"
        aria-label={`${label} (${unit})`}
        min={min}
        max={max}
        step="any"
        value={draft ?? value}
        disabled={Boolean(disabledReason)}
        onChange={(event) => {
          const input = event.currentTarget
          setDraft(input.value)
          if (Number.isFinite(input.valueAsNumber)) onChange(input.valueAsNumber)
        }}
        onBlur={() => setDraft(undefined)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <span
        className="glow-number-drag"
        title={disabledReason ?? 'Arraste para ajustar. Comece com Shift para ir mais rápido.'}
        aria-hidden="true"
        onPointerDown={(event) => {
          if (disabledReason || !event.isPrimary || event.button !== 0) return
          event.preventDefault()
          setDraft(undefined)
          drag.current = { y: event.clientY, value, step: step * (event.shiftKey ? FAST_STEP : 1) }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const start = drag.current
          if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          const steps = Math.trunc((start.y - event.clientY) / PIXELS_PER_STEP)
          onChange(Number((start.value + steps * start.step).toFixed(3)))
        }}
        onLostPointerCapture={() => { drag.current = undefined }}
      >
        <span>{unit}</span>
        <FontAwesomeIcon icon={faArrowsUpDown} />
      </span>
    </span>
  )
}
