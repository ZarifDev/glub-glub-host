import { faKey, faNetworkWired, faPlus, faUserGroup, faChevronRight } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { NearbyGroupList } from '../../components/nearby-group-list/NearbyGroupList'
import { RecoveryRow } from '../../components/recovery-row/RecoveryRow'
import { Screen } from '../../components/screen/Screen'
import { StatePanel } from '../../components/state-panel/StatePanel'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useChecks } from '../../hooks/use-checks'
import { useSubscription } from '../../hooks/use-subscription'

const NO_NEARBY_GROUPS: NearbyGroup[] = []

interface GroupsScreenProps {
  onBack?: () => void
  onChooseCode: () => void
  onChooseCreate: () => void
}

export function GroupsScreen({ onBack, onChooseCode, onChooseCreate }: GroupsScreenProps) {
  const nearbyGroups = useSubscription(hostApi.onNearbyGroups, NO_NEARBY_GROUPS)
  const { checks, refresh } = useChecks()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const radmin = checks.find((check) => check.id === 'radmin' && check.state === 'missing')
  const join = (repo: WorldRepo) => run(() => hostApi.requestJoin(repo))

  return (
    <Screen
      title="Grupos"
      onBack={onBack}
      footer={
        <ListGroup>
          <ListRow label="Entrar com código" icon={faKey} trailingIcon={faChevronRight} onClick={onChooseCode} />
          <ListRow label="Novo grupo" icon={faPlus} trailingIcon={faChevronRight} onClick={onChooseCreate} />
        </ListGroup>
      }
    >
      {nearbyGroups.length > 0 ? (
        <NearbyGroupList groups={nearbyGroups} isBusy={isBusy} onJoin={join} />
      ) : radmin ? (
        <StatePanel icon={faNetworkWired} tone="warning" title="Radmin desligado">
          <RecoveryRow recovery={radmin.recovery} onRetry={refresh} />
        </StatePanel>
      ) : (
        <StatePanel icon={faUserGroup} tone="muted" title="Nenhum grupo na rede" />
      )}
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
