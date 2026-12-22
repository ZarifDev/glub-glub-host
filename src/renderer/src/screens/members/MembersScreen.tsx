import { faRightFromBracket, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useState } from 'react'
import type { StoredRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InviteSection } from '../../components/invite-section/InviteSection'
import { ListGroup } from '../../components/list-group/ListGroup'
import { LoadedContent } from '../../components/loaded-content/LoadedContent'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'
import { membersKey } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useSubscription } from '../../hooks/use-subscription'
import { MemberRow } from './MemberRow'

interface MembersScreenProps {
  group: StoredRepo
  isOwner: boolean
  isSessionActive: boolean
  onLeftGroup: () => void
}

export function MembersScreen({ group, isOwner, isSessionActive, onLeftGroup }: MembersScreenProps) {
  const [reloadCount, setReloadCount] = useState(0)
  const presence = useSubscription(hostApi.onPresence, '')
  // reloadCount and presence change the loader identity, which makes the hook load again.
  const loadMembers = useCallback(() => hostApi.listMembers(), [reloadCount, presence])
  const { value, errorMessage } = useLoadedValue(loadMembers, { cacheKey: membersKey(group) })
  const leaving = useAsyncAction()

  const leave = () =>
    leaving.run(async () => {
      await hostApi.leaveGroup({ owner: group.owner, name: group.name })
      onLeftGroup()
    })

  return (
    <Screen page={{ title: 'Membros', icon: faUserGroup, summary: value && `${value.filter((member) => member.isOnline).length} de ${value.length} online` }}>
      <LoadedContent value={value} errorMessage={errorMessage}>
        {(members) =>
          members.length === 0 ? (
            <StatePanel icon={faUserGroup} tone="muted" title="Nenhum membro" />
          ) : (
            <ListGroup>
              {members.map((member) => (
                <MemberRow
                  key={member.login}
                  group={group}
                  member={member}
                  canManage={isOwner && !member.isOwner}
                  isRemoveBlocked={isSessionActive}
                  onChanged={() => setReloadCount((count) => count + 1)}
                />
              ))}
            </ListGroup>
          )
        }
      </LoadedContent>
      <LoadedContent value={isOwner && (value || errorMessage) ? group : undefined}>{(owned) => <InviteSection group={owned} />}</LoadedContent>
      <ListGroup>
        <ConfirmAction
          label="Remover deste PC"
          icon={faRightFromBracket}
          warning={`${group.owner}/${group.name} sai da lista. O mundo e a rede ficam intactos.`}
          confirmLabel="Remover"
          isDisabled={isSessionActive || leaving.isBusy}
          onConfirm={() => void leave()}
        />
      </ListGroup>
      <ErrorMessage message={leaving.errorMessage} />
    </Screen>
  )
}
