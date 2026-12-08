import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useCopy } from '../hooks/use-copy'
import { ActionRow } from './ActionRow'

interface CopyRowProps {
  label: string
  value: string
  shownValue?: string
}

export function CopyRow({ label, value, shownValue }: CopyRowProps) {
  const { isCopied, copy } = useCopy()
  return (
    <ActionRow
      label={label}
      value={shownValue ?? value}
      trailingIcon={isCopied ? faCheck : faCopy}
      onClick={() => copy(value)}
    />
  )
}
