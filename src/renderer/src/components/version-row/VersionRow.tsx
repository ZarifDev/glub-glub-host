import { useState } from 'react'
import type { GroupInfo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'

const UNKNOWN_VALUE = '-'
const ONLINE_MODE_OPTIONS = [
  { value: 'true', label: 'Contas oficiais' },
  { value: 'false', label: 'Por nick' }
]

const loadVersions = () => hostApi.listMinecraftVersions()
const loadGroupInfo = () => hostApi.getGroupInfo()

interface VersionRowProps {
  isOwner: boolean
  isEditBlocked: boolean
}

/** Version and online mode go to every host through the group settings; offline mode ties inventories to nicks. */
export function VersionRow({ isOwner, isEditBlocked }: VersionRowProps) {
  const { value: loaded } = useLoadedValue(loadGroupInfo)
  // Shown from what was saved: reading it back right after the write can still answer the old value.
  const [saved, setSaved] = useState<Partial<GroupInfo>>({})
  const info = loaded && { ...loaded, ...saved }
  const { value: versions } = useLoadedValue(loadVersions, isOwner)
  const { errorMessage, run } = useAsyncAction()

  const change = (chosen: Partial<GroupInfo>, task: () => Promise<void>) =>
    run(async () => {
      await task()
      setSaved((previous) => ({ ...previous, ...chosen }))
    })

  const version = info?.minecraftVersion ?? UNKNOWN_VALUE
  if (!isOwner || !versions || !info || isEditBlocked) {
    return (
      <ListGroup title="Servidor">
        <InfoRow label="Versão" value={version} />
        <InfoRow label="Contas" value={info ? (info.isOnlineMode ? 'Oficiais' : 'Por nick') : UNKNOWN_VALUE} />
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
          onChange={(chosen) => void change({ minecraftVersion: chosen }, () => hostApi.setMinecraftVersion(chosen))}
        />
        <SelectRow
          label="Contas"
          value={String(info.isOnlineMode)}
          options={ONLINE_MODE_OPTIONS}
          onChange={(chosen) => void change({ isOnlineMode: chosen === 'true' }, () => hostApi.setOnlineMode(chosen === 'true'))}
        />
        {!info.isOnlineMode && <InfoRow label="Use o mesmo nick em todo PC" />}
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
