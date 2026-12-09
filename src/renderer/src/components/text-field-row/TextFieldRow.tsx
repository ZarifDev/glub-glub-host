import { FieldRow } from '../field-row/FieldRow'

interface TextFieldRowProps {
  label: string
  value: string
  placeholder?: string
  isMonospaced?: boolean
  isReadOnly?: boolean
  onChange: (value: string) => void
}

export function TextFieldRow({ label, value, placeholder, isMonospaced, isReadOnly, onChange }: TextFieldRowProps) {
  return (
    <FieldRow label={label}>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        readOnly={isReadOnly}
        data-mono={isMonospaced || undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldRow>
  )
}
