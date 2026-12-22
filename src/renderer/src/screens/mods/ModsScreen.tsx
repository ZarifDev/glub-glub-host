import { faPuzzlePiece } from '@fortawesome/free-solid-svg-icons'
import { ModsRows } from '../../components/mods-rows/ModsRows'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { Screen } from '../../components/screen/Screen'

interface ModsScreenProps {
  groupInfo: GroupInfoState
  canEdit: boolean
  isSessionActive: boolean
}

const summarize = ({ info }: GroupInfoState): string | undefined => {
  if (!info) return undefined
  const total = (info.mods?.count ?? 0) + (info.mods?.added.length ?? 0)
  if (total === 0) return 'Sem mods'
  return total === 1 ? '1 mod' : `${total} mods`
}

export function ModsScreen({ groupInfo, canEdit, isSessionActive }: ModsScreenProps) {
  return (
    <Screen page={{ title: 'Mods', icon: faPuzzlePiece, summary: summarize(groupInfo) }}>
      <ModsRows groupInfo={groupInfo} canEdit={canEdit} isDisabled={isSessionActive} />
    </Screen>
  )
}
