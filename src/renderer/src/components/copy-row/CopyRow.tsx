import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useCopy } from '../../hooks/use-copy'
import { ActionRow } from '../action-row/ActionRow'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'

interface CopyRowProps {
  label: string
  hint?: string
  value: string
  shownValue?: string
  isDisabled?: boolean
  onCopy?: () => void
}

export function CopyRow({ label, hint, value, shownValue, isDisabled, onCopy }: CopyRowProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  return (
    <ActionRow
      label={label}
      hint={hint}
      detail={shownValue ?? value}
      feedback={<CopyFeedback isCopied={isCopied} hasFailed={Boolean(errorMessage)} />}
      trailingIcon={isCopied ? faCheck : faCopy}
      isDisabled={isDisabled || value === ''}
      onClick={() => {
        void copy(value)
        onCopy?.()
      }}
    />
  )
}
