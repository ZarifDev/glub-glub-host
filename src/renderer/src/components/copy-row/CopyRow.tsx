import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useCopy } from '../../hooks/use-copy'
import { ListRow } from '../list-row/ListRow'

interface CopyRowProps {
  label: string
  value: string
  shownValue?: string
}

export function CopyRow({ label, value, shownValue }: CopyRowProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  const displayedValue = errorMessage ? 'Não copiou' : isCopied ? 'Copiado' : (shownValue ?? value)
  return (
    <ListRow
      label={label}
      value={displayedValue}
      trailingIcon={isCopied ? faCheck : faCopy}
      trailingTone={isCopied ? 'success' : 'muted'}
      onClick={() => void copy(value)}
    />
  )
}
