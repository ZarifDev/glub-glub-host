import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './icon-button.css'

interface IconButtonProps {
  icon: IconDefinition
  label: string
  onClick: () => void
}

export function IconButton({ icon, label, onClick }: IconButtonProps) {
  return (
    <button className="icon-button" type="button" aria-label={label} title={label} onMouseDown={skipMouseFocus} onClick={onClick}>
      <FontAwesomeIcon icon={icon} />
    </button>
  )
}
