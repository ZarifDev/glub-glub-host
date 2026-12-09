import { faChevronDown } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './group-switcher.css'

interface GroupSwitcherTitleProps {
  name: string
  isOpen: boolean
  onToggle: () => void
}

export function GroupSwitcherTitle({ name, isOpen, onToggle }: GroupSwitcherTitleProps) {
  return (
    <button className="group-switcher-title" type="button" aria-expanded={isOpen} onMouseDown={skipMouseFocus} onClick={onToggle}>
      <span className="group-switcher-name">{name}</span>
      <FontAwesomeIcon className={`group-switcher-chevron${isOpen ? ' group-switcher-chevron-open' : ''}`} icon={faChevronDown} />
    </button>
  )
}
