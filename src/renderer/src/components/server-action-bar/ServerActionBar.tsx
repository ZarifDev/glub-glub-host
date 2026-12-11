import { faPlus, faRightToBracket } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './server-action-bar.css'

interface ServerActionBarProps {
  isDisabled: boolean
  onCreate: () => void
  onJoin: () => void
}

export function ServerActionBar({ isDisabled, onCreate, onJoin }: ServerActionBarProps) {
  return (
    <div className="server-action-bar">
      <button className="server-action server-action-primary" type="button" disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onCreate}>
        <FontAwesomeIcon icon={faPlus} />
        Criar
      </button>
      <button className="server-action server-action-secondary" type="button" disabled={isDisabled} onMouseDown={skipMouseFocus} onClick={onJoin}>
        <FontAwesomeIcon icon={faRightToBracket} />
        Entrar
      </button>
    </div>
  )
}
