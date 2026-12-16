import { faCaretDown } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { FieldRow } from '../field-row/FieldRow'

export interface SelectOption {
  value: string
  label: string
}

/** Holds the field's place while its value is still being read. */
const LOADING_OPTION: SelectOption = { value: '', label: '-' }

interface SelectRowProps {
  label: string
  /** For a field whose group title already names it. */
  isLabelHidden?: boolean
  value: string | undefined
  options: SelectOption[]
  isDisabled?: boolean
  onChange: (value: string) => void
}

/** Keeps one shape while loading, locked or open, so nothing on the screen jumps. */
export function SelectRow({ label, isLabelHidden, value, options, isDisabled, onChange }: SelectRowProps) {
  const isLoading = value === undefined
  const shown = isLoading ? [LOADING_OPTION] : options
  return (
    <FieldRow label={isLabelHidden ? undefined : label}>
      <select aria-label={label} value={value ?? LOADING_OPTION.value} disabled={isDisabled || isLoading} onChange={(event) => onChange(event.target.value)}>
        {shown.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FontAwesomeIcon className="field-row-caret" icon={faCaretDown} aria-hidden="true" />
    </FieldRow>
  )
}
