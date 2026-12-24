import { faUserPlus } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import { isAccountLogin } from '../../../../shared/account-login'
import type { Group, StorageKind } from '../../../../shared/contract'
import { useKnownPlayers, type Invitee } from '../../hooks/use-known-players'
import { Button } from '../button/Button'
import { InviteRow } from '../invite-row/InviteRow'
import { ListGroup } from '../list-group/ListGroup'
import { TextField } from '../text-field/TextField'
import './invite-people.css'

const LOGIN_LABELS: Record<StorageKind, string> = { github: 'Usuário do GitHub', 'google-drive': 'E-mail do Google' }

interface InvitePeopleProps {
  /** Where the server is kept, which decides what account lets someone in. */
  kind: StorageKind
  servers: Group[]
  /** Already in, already invited, and this person. */
  present: Invitee[]
  onInvite: (invitee: Invitee) => void
}

/** Anyone by their account, and whoever plays in another server with a click. */
export function InvitePeople({ kind, servers, present, onInvite }: InvitePeopleProps) {
  const { reachable, elsewhere } = useKnownPlayers(servers, kind, present)
  const [typed, setTyped] = useState('')
  /** Picked from the list, but known only by an account that does not work here. */
  const [asked, setAsked] = useState<Invitee>()
  const login = typed.trim()
  const canInvite = isAccountLogin(kind, login) && !present.some((other) => other.login.toLowerCase() === login.toLowerCase())
  const invite = () => {
    if (!canInvite) return
    onInvite({ ...asked, login })
    setTyped('')
    setAsked(undefined)
  }
  const label = asked ? `${LOGIN_LABELS[kind]} de ${asked.playerName ?? asked.login}` : LOGIN_LABELS[kind]
  return (
    <>
      <div className="invite-people">
        {/* Another person starts it over, ready for typing. */}
        <TextField key={asked?.login} label={label} hint="Conta de quem você quer chamar" value={typed} isFocusedAtOnce={asked !== undefined} onChange={setTyped} onEnter={invite} />
        <Button label="Convidar" hint="Chama esta pessoa para o servidor" icon={faUserPlus} variant="secondary" isDisabled={!canInvite} onClick={invite} />
      </div>
      {reachable.length + elsewhere.length > 0 && (
        <ListGroup title="De outros servidores" isPlain>
          {reachable.map((player) => <InviteRow key={player.login} player={player} state="available" onClick={() => onInvite(player)} />)}
          {elsewhere.map((player) => <InviteRow key={player.login} player={player} state="unknown" onClick={() => { setTyped(''); setAsked(player) }} />)}
        </ListGroup>
      )}
    </>
  )
}
