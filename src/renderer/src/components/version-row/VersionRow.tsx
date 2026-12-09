import { useCallback, useState } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'

const UNKNOWN_VERSION = '-'
const ONLINE_MODE_OPTIONS = [
  { value: 'true', label: 'Contas oficiais' },
  { value: 'false', label: 'Por nick' }
]

const loadVersions = () => hostApi.listMinecraftVersions()

interface VersionRowProps {
  isOwner: boolean
  isEditBlocked: boolean
}

/** Version and online mode go to every host through the group settings; offline mode ties inventories to nicks. */
export function VersionRow({ isOwner, isEditBlocked }: VersionRowProps) {
  const [reloadCount, setReloadCount] = useState(0)
  // reloadCount changes the loader identity, which makes the hook load again.
  const loadGroupInfo = useCallback(() => hostApi.getGroupInfo(), [reloadCount])
  const { value: info } = useLoadedValue(loadGroupInfo)
  const { value: versions } = useLoadedValue(loadVersions, isOwner)
  const { errorMessage, run } = useAsyncAction()

  const change = (task: () => Promise<void>) =>
    run(async () => {
      await task()
      setReloadCount((count) => count + 1)
    })

  const version = info?.minecraftVersion ?? UNKNOWN_VERSION
  if (!isOwner || !versions || !info || isEditBlocked) {
    return (
      <ListGroup title="Servidor">
        <InfoRow label="Versão" value={version} />
        {info && <InfoRow label="Contas" value={info.isOnlineMode ? 'Oficiais' : 'Por nick'} />}
      </ListGroup>
    )
  }
  return (
    <>
      <ListGroup title="Servidor" hasFields>
        <SelectRow
          label="Versão"
          value={version}
          options={versions.map((option) => ({ value: option, label: option }))}
          onChange={(chosen) => void change(() => hostApi.setMinecraftVersion(chosen))}
        />
        <SelectRow
          label="Contas"
          value={String(info.isOnlineMode)}
          options={ONLINE_MODE_OPTIONS}
          onChange={(chosen) => void change(() => hostApi.setOnlineMode(chosen === 'true'))}
        />
        {!info.isOnlineMode && <InfoRow label="Use o mesmo nick em todo PC" />}
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
