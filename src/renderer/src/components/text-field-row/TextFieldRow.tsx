import { FieldRow } from '../field-row/FieldRow'

interface TextFieldRowProps {
  label: string
  hint?: string
  value: string
  placeholder?: string
  isReadOnly?: boolean
  onChange: (value: string) => void
}

export function TextFieldRow({ label, hint, value, placeholder, isReadOnly, onChange }: TextFieldRowProps) {
  return (
    <FieldRow label={label} hint={hint}>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        readOnly={isReadOnly}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldRow>
  )
}
