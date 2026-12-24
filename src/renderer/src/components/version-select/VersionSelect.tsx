import { LOADER_NAMES } from '../../../../shared/mod-loaders'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'

interface VersionSelectProps {
  groupInfo: GroupInfoState
  versions?: string[]
  isEditable: boolean
}

/** The version goes to every host through the group settings. */
export function VersionSelect({ groupInfo: { repo, info, save }, versions, isEditable }: VersionSelectProps) {
  const { errorMessage, run } = useAsyncAction()
  const version = info?.minecraftVersion
  const change = (minecraftVersion: string) =>
    run(() => save({ minecraftVersion }, () => hostApi.setMinecraftVersion(repo, minecraftVersion)))
  const known = versions ?? []
  const options = version && !known.includes(version) ? [version, ...known] : known

  const loader = info?.loader
  const loaderLabel = loader ? LOADER_NAMES[loader] : 'Vanilla'
  return (
    <>
      <SelectRow
        label="Versão"
        hint="Versão do Minecraft do servidor"
        value={version}
        options={options.map((option) => ({ value: option, label: option === version ? `${option} (${loaderLabel})` : option }))}
        isDisabled={!isEditable || !versions}
        onChange={(chosen) => void change(chosen)}
      />
      <ErrorMessage message={errorMessage} />
    </>
  )
}
