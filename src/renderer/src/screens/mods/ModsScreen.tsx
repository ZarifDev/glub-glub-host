import { ModsRows } from '../../components/mods-rows/ModsRows'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { Screen } from '../../components/screen/Screen'

interface ModsScreenProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
  onBack: () => void
}

export function ModsScreen({ groupInfo, canEdit, isSessionActive, onBack }: ModsScreenProps) {
  return (
    <Screen title="Mods" onBack={onBack}>
      <ModsRows groupInfo={groupInfo} canEdit={canEdit} isDisabled={isSessionActive} />
    </Screen>
  )
}
