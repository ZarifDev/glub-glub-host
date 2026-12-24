import './text-field.css'

interface TextFieldProps {
  label: string
  hint?: string
  value: string
  /** What a step screen asks for is ready for typing as soon as it opens. */
  isFocusedAtOnce?: boolean
  isDisabled?: boolean
  maxLength?: number
  onChange: (value: string) => void
  onEnter?: () => void
}

export function TextField({ label, hint, value, isFocusedAtOnce = true, isDisabled, maxLength, onChange, onEnter }: TextFieldProps) {
  return (
    <label className="text-field" title={hint}>
      <span className="text-field-label">{label}</span>
      <input className="text-field-input" type="text" value={value} disabled={isDisabled} maxLength={maxLength} autoFocus={isFocusedAtOnce} spellCheck={false} autoComplete="off" onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && onEnter?.()} />
    </label>
  )
}
