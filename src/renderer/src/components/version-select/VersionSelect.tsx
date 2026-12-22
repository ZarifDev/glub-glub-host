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
export function VersionSelect({ groupInfo: { info, update }, versions, isEditable }: VersionSelectProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const version = info?.minecraftVersion
  const change = (minecraftVersion: string) =>
    run(async () => {
      await hostApi.setMinecraftVersion(minecraftVersion)
      update({ minecraftVersion })
    })
  const known = versions ?? []
  const options = version && !known.includes(version) ? [version, ...known] : known

  const loader = info?.loader
  const loaderLabel = loader === 'forge' ? 'Forge' : loader === 'fabric' ? 'Fabric' : 'Vanilla'
  return (
    <div className="version-settings">
      <SelectRow
        label="Versão"
        value={version}
        options={options.map((option) => ({ value: option, label: option }))}
        isDisabled={!isEditable || !versions || isBusy}
        onChange={(chosen) => void change(chosen)}
      />
      {info && <span className="version-loader motion-reveal" title="Tipo de servidor">{loaderLabel}</span>}
      <ErrorMessage message={errorMessage} />
    </div>
  )
}
