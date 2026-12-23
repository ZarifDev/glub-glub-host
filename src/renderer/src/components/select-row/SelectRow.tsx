import { faSort } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { ReactNode } from 'react'
import { FieldRow } from '../field-row/FieldRow'

export interface SelectOption {
  value: string
  label: string
  isDestructive?: boolean
  isDisabled?: boolean
}

/** Holds the field's place while its value is still being read. */
const LOADING_OPTION: SelectOption = { value: '', label: '-' }

interface SelectRowProps {
  label: string
  hint?: string
  /** An icon before the label, and a short state after it. */
  leading?: ReactNode
  note?: ReactNode
  value: string | undefined
  options: SelectOption[]
  isDisabled?: boolean
  onChange: (value: string) => void
}

/** Keeps one shape while loading, locked or open, so nothing on the screen jumps. */
export function SelectRow({ label, hint, leading, note, value, options, isDisabled, onChange }: SelectRowProps) {
  const isLoading = value === undefined
  const shown = isLoading ? [LOADING_OPTION] : options
  return (
    <FieldRow label={label} hint={hint} leading={leading} note={note}>
      <select aria-label={label} value={value ?? LOADING_OPTION.value} disabled={isDisabled || isLoading} onChange={(event) => onChange(event.target.value)}>
        {shown.map((option) => (
          <option key={option.value} value={option.value} disabled={option.isDisabled} data-destructive={option.isDestructive || undefined}>
            {option.label}
          </option>
        ))}
      </select>
      <FontAwesomeIcon className="field-row-caret row-trailing-icon" icon={faSort} aria-hidden="true" />
    </FieldRow>
  )
}
