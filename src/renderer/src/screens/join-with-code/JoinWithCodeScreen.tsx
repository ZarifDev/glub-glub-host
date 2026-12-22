import { faPaste } from '@fortawesome/free-solid-svg-icons'
import type { StorageKind } from '../../../../shared/contract'
import { Button } from '../../components/button/Button'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NearbyGroupList } from '../../components/nearby-group-list/NearbyGroupList'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { useNearbyGroups } from '../../hooks/use-nearby-groups'
import { useCodeJoin } from './use-code-join'

interface JoinWithCodeScreenProps {
  hasAccountFor: (kind: StorageKind) => boolean
  onBack: () => void
}

export function JoinWithCodeScreen({ hasAccountFor, onBack }: JoinWithCodeScreenProps) {
  const { inviteCode, setInviteCode, isBusy, errorMessage, submit } = useCodeJoin(hasAccountFor)
  const nearby = useNearbyGroups(hasAccountFor)

  return (
    <StepScreen
      title="Entrar com código"
      onBack={onBack}
      onSubmit={submit}
      errorMessage={errorMessage ?? nearby.errorMessage}
      bottom={nearby.nearbyGroups.length > 0 && <NearbyGroupList groups={nearby.nearbyGroups} isBusy={isBusy || nearby.isBusy} onJoin={nearby.join} />}
      actions={<Button label="Colar e entrar" icon={faPaste} isSubmit isBusy={isBusy} />}
    >
      <ListGroup hasFields>
        <TextFieldRow label="Código ou dono/servidor" value={inviteCode} onChange={setInviteCode} />
      </ListGroup>
    </StepScreen>
  )
}
