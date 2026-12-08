interface FieldRowProps {
  label: string
  value: string
  placeholder?: string
  type?: 'text' | 'password' | 'number'
  onChange: (value: string) => void
}

export function FieldRow({ label, value, placeholder, type = 'text', onChange }: FieldRowProps) {
  return (
    <label className="row">
      <span className="row-label">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}
