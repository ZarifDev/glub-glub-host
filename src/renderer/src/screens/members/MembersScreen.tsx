import { faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useState } from 'react'
import type { Group, GroupMember } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { InviteSection } from '../../components/invite-section/InviteSection'
import { ListGroup } from '../../components/list-group/ListGroup'
import { LoadedContent } from '../../components/loaded-content/LoadedContent'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { membersKey } from '../../hooks/cache-keys'
import type { Invitee } from '../../hooks/use-known-players'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useSessionStatus } from '../../hooks/use-session-status'
import { useSubscription } from '../../hooks/use-subscription'
import { byPresence, isPresent } from '../../components/member-menu/member-presence'
import { MemberInvites } from './MemberInvites'
import { MemberPage } from './MemberPage'
import { MemberRow } from './MemberRow'
import './members.css'

interface MembersScreenProps {
  group: Group
  /** The ones on this PC, whose people can be called to this one. */
  servers: Group[]
  /** This person, under each account. */
  self: Invitee[]
  selfLogin: string
  isOwner: boolean
  isSessionActive: boolean
  openLogin?: string
  onOpenMember: (login?: string) => void
}

export function MembersScreen({ group, servers, self, selfLogin, isOwner, isSessionActive, openLogin, onOpenMember }: MembersScreenProps) {
  const [reloadCount, setReloadCount] = useState(0)
  const presence = useSubscription(hostApi.onPresence, '')
  // reloadCount and presence change the loader identity, which makes the hook load again.
  const loadMembers = useCallback(() => hostApi.listMembers(), [reloadCount, presence])
  const { value, errorMessage } = useLoadedValue(loadMembers, { cacheKey: membersKey(group) })
  const reload = () => setReloadCount((count) => count + 1)
  const { loginsInGame } = useSessionStatus(group)
  const opened = value?.find((member) => member.login === openLogin)
  const access = { group, selfLogin, isOwner, isRemoveBlocked: isSessionActive, onChanged: reload }
  const memberRow = (member: GroupMember) => (
    <MemberRow key={member.login} member={member} loginsInGame={loginsInGame} access={access} onOpen={() => onOpenMember(member.login)} />
  )

  if (opened) {
    return (
      <MemberPage key={opened.login} member={opened} loginsInGame={loginsInGame} access={access} onRemoved={() => onOpenMember()} />
    )
  }
  const online = value?.filter((member) => isPresent(member, loginsInGame)).length

  return (
    <Screen page={{ title: 'Membros', icon: faUserGroup, summary: value && `${online} de ${value.length} online` }} heroActions={isOwner && <InviteSection group={group} />}>
      <LoadedContent value={value} errorMessage={errorMessage}>
        {(members) =>
          members.length === 0 ? (
            <StatePanel icon={faUserGroup} tone="muted" title="Nenhum membro" />
          ) : (
            <ListGroup>
              {[...members.filter((member) => member.isOwner), ...byPresence(members.filter((member) => !member.isOwner), loginsInGame)].map(memberRow)}
            </ListGroup>
          )
        }
      </LoadedContent>
      {isOwner && value && <MemberInvites group={group} members={value} servers={servers} self={self} onInvited={reload} />}
    </Screen>
  )
}
