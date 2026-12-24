import { faCheck, faPlus, faUserMinus } from '@fortawesome/free-solid-svg-icons'
import { Avatar } from '../avatar/Avatar'
import type { Invitee } from '../../hooks/use-known-players'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { MorphIcon } from '../morph-icon/MorphIcon'
import './invite-row.css'

const PRESENTATION = {
  available: { icon: faPlus, hint: 'Convida para este servidor' },
  /** The account that works here has to be asked. */
  unknown: { icon: faPlus, hint: 'Pede a conta desta pessoa' },
  added: { icon: faUserMinus, hint: 'Tira o convite' },
  sent: { icon: faCheck, hint: 'Falta a pessoa aceitar' }
}

interface InviteRowProps {
  player: Invitee
  state: keyof typeof PRESENTATION
  onClick?: () => void
}

/** Someone who could come: dimmed until invited. */
export function InviteRow({ player, state, onClick }: InviteRowProps) {
  const { icon, hint } = PRESENTATION[state]
  const name = player.playerName ?? player.login
  return (
    <button className="list-row invite-row" data-state={state} type="button" title={hint} aria-disabled={!onClick} onMouseDown={skipMouseFocus} onClick={onClick}>
      <Avatar login={player.login} nick={player.playerName} photo={player.photo} isGitHubPhoto={player.isGitHubPhoto} />
      <span className="invite-row-name">{name}</span>
      {state === 'sent' && <span className="row-note">Convidado</span>}
      <MorphIcon className="row-trailing-icon tone-muted" icon={icon} />
    </button>
  )
}
