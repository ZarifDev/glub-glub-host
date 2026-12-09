import { hostApi } from '../../app/glub-glub-host'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ListRow } from '../list-row/ListRow'

const UNKNOWN_VERSION = '-'

const loadGroupInfo = () => hostApi.getGroupInfo()

export function VersionRow() {
  const { value } = useLoadedValue(loadGroupInfo)
  return <ListRow label="Versão" value={value?.minecraftVersion ?? UNKNOWN_VERSION} />
}
