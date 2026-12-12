import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'

const loadVersions = () => hostApi.listMinecraftVersions()

interface VersionSelectProps {
  groupInfo: GroupInfoState
  isEditable: boolean
}

/** The version goes to every host through the group settings. */
export function VersionSelect({ groupInfo: { info, update }, isEditable }: VersionSelectProps) {
  const { value: versions } = useLoadedValue(loadVersions, isEditable)
  const { isBusy, errorMessage, run } = useAsyncAction()
  const version = info?.minecraftVersion
  const change = (minecraftVersion: string) =>
    run(async () => {
      await hostApi.setMinecraftVersion(minecraftVersion)
      update({ minecraftVersion })
    })
  const known = versions ?? (version ? [version] : [])

  return (
    <div>
      <SelectRow
        label="Versão"
        value={version}
        options={known.map((option) => ({ value: option, label: option }))}
        isDisabled={!isEditable || !versions || isBusy}
        onChange={(chosen) => void change(chosen)}
      />
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
