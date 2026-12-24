import { faUserGroup } from '@fortawesome/free-solid-svg-icons'
import type { Group } from '../../../../shared/contract'
import { InvitePeople } from '../../components/invite-people/InvitePeople'
import { InviteRow } from '../../components/invite-row/InviteRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import type { Invitee } from '../../hooks/use-known-players'
import type { ServerDraft } from './use-server-draft'

interface NewServerMembersProps {
  draft: ServerDraft
  servers: Group[]
  self: Invitee[]
}

/** The invitations go out when the server is saved. */
export function NewServerMembers({ draft: { storage, invitees, addInvitee, dropInvitee }, servers, self }: NewServerMembersProps) {
  return (
    <Screen page={{ title: 'Membros', icon: faUserGroup, summary: invitees.length === 1 ? '1 convidado' : `${invitees.length} convidados` }}>
      {invitees.length > 0 && (
        <ListGroup title="Adicionados" isPlain>
          {invitees.map((invitee) => <InviteRow key={invitee.login} player={invitee} state="added" onClick={() => dropInvitee(invitee.login)} />)}
        </ListGroup>
      )}
      <InvitePeople kind={storage} servers={servers} present={[...self, ...invitees]} onInvite={addInvitee} />
    </Screen>
  )
}
