import type { Picture } from '../../../../shared/contract'
import { Avatar } from '../avatar/Avatar'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import './profile-button.css'

interface ProfileButtonProps {
  login: string
  nick: string
  picture: Picture
  onClick: () => void
}

export function ProfileButton({ login, nick, picture, onClick }: ProfileButtonProps) {
  return (
    <button className="profile-button" type="button" aria-label="Ajustes" title="Ajustes" onMouseDown={skipMouseFocus} onClick={onClick}>
      <Avatar login={login} nick={nick} {...picture} />
    </button>
  )
}
