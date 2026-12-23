import { faPenToSquare } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useState, type KeyboardEvent } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './group-title.css'

interface GroupTitleProps {
  name: string
  isEditable: boolean
  isBusy: boolean
  onRename: (name: string) => Promise<unknown>
}

/** The title is where the group is renamed: click, type, Enter. */
export function GroupTitle({ name, isEditable, isBusy, onRename }: GroupTitleProps) {
  const [draft, setDraft] = useState<string>()
  if (!isEditable) return name
  if (draft === undefined) {
    return (
      <button className="group-title-button" type="button" title="Renomear servidor" disabled={isBusy} onMouseDown={skipMouseFocus} onClick={() => setDraft(name)}>
        <span className="group-title-text">{name}</span>
        <FontAwesomeIcon className="group-title-pencil" icon={faPenToSquare} />
      </button>
    )
  }
  const handleKey = async (event: KeyboardEvent) => {
    if (event.key === 'Escape') setDraft(undefined)
    if (event.key !== 'Enter') return
    event.preventDefault()
    const next = draft.trim()
    if (next === '' || isBusy) return
    if (next !== name) await onRename(next)
    setDraft(undefined)
  }
  return (
    <input
      className="group-title-input"
      aria-label="Nome do servidor"
      value={draft}
      autoFocus
      readOnly={isBusy}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => void handleKey(event)}
      onBlur={() => !isBusy && setDraft(undefined)}
    />
  )
}
