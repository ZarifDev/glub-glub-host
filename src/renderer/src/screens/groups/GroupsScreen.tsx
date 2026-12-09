import { faKey, faPlus, faUserGroup } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ActionRow } from '../../components/action-row/ActionRow'
import { NearbyGroupList } from '../../components/nearby-group-list/NearbyGroupList'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSubscription } from '../../hooks/use-subscription'

const NO_NEARBY_GROUPS: NearbyGroup[] = []

interface GroupsScreenProps {
  onBack?: () => void
  onChooseCode: () => void
  onChooseCreate: () => void
}

export function GroupsScreen({ onBack, onChooseCode, onChooseCreate }: GroupsScreenProps) {
  const nearbyGroups = useSubscription(hostApi.onNearbyGroups, NO_NEARBY_GROUPS)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const join = (repo: WorldRepo) => run(() => hostApi.requestJoin(repo))

  return (
    <Screen
      title="Grupos"
      onBack={onBack}
      footer={
        <ListGroup>
          <ActionRow label="Entrar com código" icon={faKey} onClick={onChooseCode} />
          <ActionRow label="Novo grupo" icon={faPlus} onClick={onChooseCreate} />
        </ListGroup>
      }
    >
      {nearbyGroups.length > 0 ? (
        <NearbyGroupList groups={nearbyGroups} isBusy={isBusy} onJoin={join} />
      ) : (
        <StatePanel icon={faUserGroup} tone="muted" title="Nenhum grupo na rede" detail="Crie um grupo ou entre com um código." />
      )}
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
