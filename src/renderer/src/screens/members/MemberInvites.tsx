import { useCallback } from 'react'
import type { Group, GroupMember } from '../../../../shared/contract'
import { storageKindOf } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InvitePeople } from '../../components/invite-people/InvitePeople'
import { InviteRow } from '../../components/invite-row/InviteRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { invitedKey } from '../../hooks/cache-keys'
import { saveCached } from '../../hooks/loaded-cache'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { Invitee } from '../../hooks/use-known-players'
import { useLoadedValue } from '../../hooks/use-loaded-value'

interface MemberInvitesProps {
  group: Group
  members: GroupMember[]
  servers: Group[]
  self: Invitee[]
  /** In Google Drive whoever is invited is already in. */
  onInvited: () => void
}

/** For the owner to call people, and to see who has not answered yet. */
export function MemberInvites({ group, members, servers, self, onInvited }: MemberInvitesProps) {
  const loadInvited = useCallback(() => hostApi.listInvitedLogins(group), [group.owner, group.name, members.length])
  const { value: invited, errorMessage: loadError } = useLoadedValue(loadInvited, { cacheKey: invitedKey(group) })
  const { errorMessage, run } = useAsyncAction()
  const waiting: Invitee[] = (invited ?? []).filter((login) => !members.some((member) => member.login.toLowerCase() === login.toLowerCase())).map((login) => ({ login }))
  const invite = ({ login }: Invitee) =>
    void run(async () => {
      await saveCached<string[]>(invitedKey(group), (logins) => [...logins, login], () => hostApi.inviteMember(group, login))
      onInvited()
    })
  return (
    <>
      {waiting.length > 0 && (
        <ListGroup title="Convidados" isPlain>
          {waiting.map((invitee) => <InviteRow key={invitee.login} player={invitee} state="sent" />)}
        </ListGroup>
      )}
      <InvitePeople kind={storageKindOf(group)} servers={servers} present={[...self, ...members, ...waiting]} onInvite={invite} />
      <ErrorMessage message={errorMessage ?? loadError} />
    </>
  )
}
