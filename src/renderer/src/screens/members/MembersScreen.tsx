import { faRightFromBracket, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useState } from 'react'
import type { GroupMember } from '../../../../shared/contract'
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
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { MemberDetailScreen } from './MemberDetailScreen'

const memberStatus = ({ isOwner, isOperator, isOnline }: GroupMember): string =>
  [isOwner ? 'Dono' : isOperator ? 'Operador' : undefined, isOnline ? 'Online' : 'Offline'].filter(Boolean).join(' · ')

interface MembersScreenProps {
  isOwner: boolean
  isSessionActive: boolean
  onLeftGroup: () => void
  onBack: () => void
}

export function MembersScreen({ isOwner, isSessionActive, onLeftGroup, onBack }: MembersScreenProps) {
  const [reloadCount, setReloadCount] = useState(0)
  // reloadCount changes the loader identity, which makes the hook load again.
  const loadMembers = useCallback(() => hostApi.listMembers(), [reloadCount])
  const { value, errorMessage } = useLoadedValue(loadMembers)
  const [selectedLogin, setSelectedLogin] = useState<string>()
  const leaving = useAsyncAction()

  const selected = value?.find((member) => member.login === selectedLogin)
  if (selected) {
    return (
      <MemberDetailScreen
        member={selected}
        isRemoveBlocked={isSessionActive}
        onChanged={() => setReloadCount((count) => count + 1)}
        onBack={() => setSelectedLogin(undefined)}
      />
    )
  }
  const leave = () =>
    leaving.run(async () => {
      await hostApi.leaveGroup()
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
                    onClick={() => setSelectedLogin(member.login)}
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
      {isOwner && (value || errorMessage) && <InviteSection />}
      {!isOwner && (
        <ListGroup>
          <ConfirmAction
            label="Sair do grupo"
            icon={faRightFromBracket}
            warning="Você sai do grupo e da rede do Radmin. Para voltar, só com convite."
            confirmLabel="Sair do grupo"
            isDisabled={isSessionActive || leaving.isBusy}
            onConfirm={() => void leave()}
          />
        </ListGroup>
      )}
      <ErrorMessage message={leaving.errorMessage} />
    </Screen>
  )
}
