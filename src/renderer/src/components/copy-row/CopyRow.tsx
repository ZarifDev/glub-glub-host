import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useCopy } from '../../hooks/use-copy'
import { ActionRow } from '../action-row/ActionRow'

interface CopyRowProps {
  label: string
  value: string
  shownValue?: string
  isDisabled?: boolean
  onCopy?: () => void
}

export function CopyRow({ label, value, shownValue, isDisabled, onCopy }: CopyRowProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  const detail = errorMessage ? 'Não copiou' : isCopied ? 'Copiado' : (shownValue ?? value)
  return (
    <ActionRow
      label={label}
      detail={detail}
      icon={isCopied ? faCheck : faCopy}
      tone={isCopied ? 'success' : 'accent'}
      trailingIcon={faCopy}
      isDisabled={isDisabled || value === ''}
      onClick={() => {
        void copy(value)
        onCopy?.()
      }}
    />
  )
}
