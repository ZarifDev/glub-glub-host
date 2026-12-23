import { faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { useEffect, useRef } from 'react'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './section-toggle.css'

// Only the page scrolls, never the window around it.
const SHOW_WHAT_OPENED: ScrollIntoViewOptions & { container: 'nearest' } = { block: 'nearest', container: 'nearest' }

interface SectionToggleProps {
  title: string
  isOpen: boolean
  onToggle: () => void
}

/** The title of a part of the page that starts hidden. */
export function SectionToggle({ title, isOpen, onToggle }: SectionToggleProps) {
  const toggle = useRef<HTMLButtonElement>(null)
  // A part opening below the edge of the window would look like nothing happened: show a bit of it.
  useEffect(() => {
    if (isOpen) toggle.current?.scrollIntoView(SHOW_WHAT_OPENED)
  }, [isOpen])
  return (
    <button ref={toggle} className="section-toggle" type="button" aria-expanded={isOpen} onMouseDown={skipMouseFocus} onClick={onToggle}>
      {title}
      <FontAwesomeIcon className="section-toggle-chevron" icon={isOpen ? faChevronUp : faChevronDown} aria-hidden="true" />
    </button>
  )
}
