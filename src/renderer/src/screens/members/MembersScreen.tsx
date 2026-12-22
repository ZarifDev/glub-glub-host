import { faRightFromBracket, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { startTransition, useCallback, useState } from 'react'
import type { GroupMember, StoredRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Avatar } from '../../components/avatar/Avatar'
import { ConfirmAction } from '../../components/confirm-action/ConfirmAction'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { InviteSection } from '../../components/invite-section/InviteSection'
import { ListGroup } from '../../components/list-group/ListGroup'
import { LoadedContent } from '../../components/loaded-content/LoadedContent'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'
import { membersKey } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useSubscription } from '../../hooks/use-subscription'
import { MemberDetailScreen } from './MemberDetailScreen'

const memberStatus = ({ isOwner, isOperator, isOnline }: GroupMember): string =>
  [isOwner ? 'Dono' : isOperator ? 'Operador' : undefined, isOnline ? 'Online' : 'Offline'].filter(Boolean).join(' · ')

interface MembersScreenProps {
  group: StoredRepo
  isOwner: boolean
  isSessionActive: boolean
  onLeftGroup: () => void
  onBack: () => void
}

export function MembersScreen({ group, isOwner, isSessionActive, onLeftGroup, onBack }: MembersScreenProps) {
  const [reloadCount, setReloadCount] = useState(0)
  const presence = useSubscription(hostApi.onPresence, '')
  // reloadCount and presence change the loader identity, which makes the hook load again.
  const loadMembers = useCallback(() => hostApi.listMembers(), [reloadCount, presence])
  const { value, errorMessage } = useLoadedValue(loadMembers, { cacheKey: membersKey(group) })
  const [selectedLogin, setSelectedLogin] = useState<string>()
  const showMember = (login: string | undefined) => startTransition(() => setSelectedLogin(login))
  const leaving = useAsyncAction()

  const selected = value?.find((member) => member.login === selectedLogin)
  if (selected) {
    return (
      <MemberDetailScreen
        group={group}
        member={selected}
        isRemoveBlocked={isSessionActive}
        onChanged={() => setReloadCount((count) => count + 1)}
        onBack={() => showMember(undefined)}
      />
    )
  }
  const leave = () =>
    leaving.run(async () => {
      await hostApi.leaveGroup({ owner: group.owner, name: group.name })
      onLeftGroup()
    })

  return (
    <Screen title="Membros" onBack={onBack}>
      <LoadedContent value={value} errorMessage={errorMessage}>
        {(members) =>
          members.length === 0 ? (
            <StatePanel icon={faUserGroup} tone="muted" title="Nenhum membro" />
          ) : (
            <ListGroup>
              {members.map((member) =>
                isOwner && !member.isOwner ? (
                  <ActionRow
                    key={member.login}
                    leading={<Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} />}
                    label={member.playerName ?? member.login}
                    detail={memberStatus(member)}
                    onClick={() => showMember(member.login)}
                  />
                ) : (
                  <InfoRow
                    key={member.login}
                    leading={<Avatar login={member.login} nick={member.playerName} photo={member.photo} isGitHubPhoto={member.isGitHubPhoto} />}
                    label={member.playerName ?? member.login}
                    value={memberStatus(member)}
                    valueTone={member.isOnline ? 'success' : 'muted'}
                  />
                )
              )}
            </ListGroup>
          )
        }
      </LoadedContent>
      <LoadedContent value={isOwner && (value || errorMessage) ? group : undefined}>{(owned) => <InviteSection group={owned} />}</LoadedContent>
      {!isOwner && (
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
      )}
      <ErrorMessage message={leaving.errorMessage} />
    </Screen>
  )
}
