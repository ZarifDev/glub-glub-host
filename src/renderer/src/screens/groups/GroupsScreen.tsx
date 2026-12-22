import { faKey, faPlus } from '@fortawesome/free-solid-svg-icons'
import type { NearbyGroup, StorageKind, StoredRepo } from '../../../../shared/contract'
import { storageKindOf } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { NearbyGroupList } from '../../components/nearby-group-list/NearbyGroupList'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useSubscription } from '../../hooks/use-subscription'

const NO_NEARBY_GROUPS: NearbyGroup[] = []

interface GroupsScreenProps {
  hasAccountFor: (kind: StorageKind) => boolean
  onBack?: () => void
  onChooseCode: () => void
  onChooseCreate: () => void
}

export function GroupsScreen({ hasAccountFor, onBack, onChooseCode, onChooseCreate }: GroupsScreenProps) {
  const nearbyGroups = useSubscription(hostApi.onNearbyGroups, NO_NEARBY_GROUPS)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const join = (repo: StoredRepo) => {
    if (hasAccountFor(storageKindOf(repo))) void run(() => hostApi.requestJoin(repo))
  }

  return (
    <StepScreen
      title="Por onde começamos?"
      actions={
        <>
          <ErrorMessage message={errorMessage} />
          <Button label="Criar grupo" icon={faPlus} isDisabled={isBusy} onClick={onChooseCreate} />
          <Button label="Entrar com código" icon={faKey} variant="secondary" isDisabled={isBusy} onClick={onChooseCode} />
          {onBack && <Button label="Voltar" variant="secondary" isDisabled={isBusy} onClick={onBack} />}
        </>
      }
      bottom={nearbyGroups.length > 0 && <NearbyGroupList groups={nearbyGroups} isBusy={isBusy} onJoin={join} />}
    />
  )
}
