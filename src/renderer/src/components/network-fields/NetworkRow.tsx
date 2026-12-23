import { faCheck, faCopy, faPenToSquare, faXmark, type IconDefinition } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { KeyboardEvent } from 'react'
import { useCopy } from '../../hooks/use-copy'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { MorphIcon } from '../morph-icon/MorphIcon'

interface NetworkRowProps {
  label: string
  value: string
  shown: string
  draft?: string
  isBusy: boolean
  isEditDisabled?: boolean
  onDraft: (draft: string) => void
  onEdit?: () => void
  onSave: () => void
  onCancel: () => void
}

export function NetworkRow({ label, value, shown, draft, isBusy, isEditDisabled, onDraft, onEdit, onSave, onCancel }: NetworkRowProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  const copyValue = () => void copy(value)
  const name = label.toLowerCase()
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onCancel()
    if (event.key !== 'Enter') return
    event.preventDefault()
    onSave()
  }

  if (draft !== undefined) {
    return (
      <div className="network-row">
        <span className="network-row-label">{label}</span>
        <input
          className="network-row-value"
          aria-label={label}
          placeholder={label}
          value={draft}
          autoFocus
          readOnly={isBusy}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={handleKey}
        />
        <RowAction icon={faCheck} label="Salvar" isDisabled={isBusy} onClick={onSave} />
        <RowAction icon={faXmark} label="Cancelar" isDestructive isDisabled={isBusy} onClick={onCancel} />
      </div>
    )
  }
  return (
    <div className="network-row copy-anchor">
      <button className="network-row-value" type="button" title={`${onEdit ? 'Editar' : 'Copiar'} ${name}`} disabled={Boolean(onEdit && isEditDisabled)} onMouseDown={skipMouseFocus} onClick={onEdit ?? copyValue}>
        <span className="network-row-label">{label}</span>
        <span className="network-row-text">
          {shown}
        </span>
        {onEdit && <FontAwesomeIcon className="network-row-pencil" icon={faPenToSquare} />}
      </button>
      <RowAction icon={isCopied ? faCheck : faCopy} label={`Copiar ${name}`} isCopied={isCopied} isDisabled={value === ''} onClick={copyValue} />
      <CopyFeedback isCopied={isCopied} hasFailed={Boolean(errorMessage)} />
    </div>
  )
}

interface RowActionProps {
  icon: IconDefinition
  label: string
  isCopied?: boolean
  isDestructive?: boolean
  isDisabled: boolean
  onClick: () => void
}

function RowAction({ icon, label, isCopied, isDestructive, isDisabled, onClick }: RowActionProps) {
  return (
    <button className={`network-row-action motion-reveal${isDestructive ? ' tone-danger' : ''}${isCopied === undefined ? '' : ' copy-target'}`} type="button" aria-label={label} title={label} disabled={isDisabled} data-copied={isCopied || undefined} onMouseDown={skipMouseFocus} onClick={onClick}>
      <MorphIcon className="row-trailing-icon" icon={icon} />
    </button>
  )
}
