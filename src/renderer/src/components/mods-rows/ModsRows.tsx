import { faFileArrowUp, faLink, faTrash } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GroupInfo, ModLoader } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useSubscription } from '../../hooks/use-subscription'
import { ActionRow } from '../action-row/ActionRow'
import { ConfirmAction } from '../confirm-action/ConfirmAction'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'
import { TextFieldRow } from '../text-field-row/TextFieldRow'
import { TransferSlot } from '../transfer-bar/TransferSlot'

const LOADER_OPTIONS: { value: ModLoader; label: string }[] = [
  { value: 'forge', label: 'Forge' },
  { value: 'fabric', label: 'Fabric' }
]

const loadGroupInfo = () => hostApi.getGroupInfo()

const describeMods = (mods: GroupInfo['mods']): string =>
  mods ? `${mods.count} · ${LOADER_OPTIONS.find((option) => option.value === mods.loader)?.label}` : 'Nenhum'

interface ModsRowsProps {
  isOwner: boolean
  isDisabled: boolean
}

/** The owner points at a modpack folder; everyone else only sees how many mods the group has. */
export function ModsRows({ isOwner, isDisabled }: ModsRowsProps) {
  const { value: info } = useLoadedValue(loadGroupInfo)
  const [loader, setLoader] = useState<ModLoader>('forge')
  const [modpackLink, setModpackLink] = useState('')
  // Shown from what was just done: reading it back right after the write can still answer the old value.
  const [saved, setSaved] = useState<{ mods: GroupInfo['mods'] }>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const mods = saved ? saved.mods : info?.mods
  const progress = useSubscription(hostApi.onModsProgress, undefined)
  // The upload goes on if this screen is left, so coming back still shows it.
  const isSending = isBusy || progress !== undefined

  const send = async () => {
    const folder = await hostApi.pickWorldFolder()
    if (!folder) return
    await run(async () => {
      await hostApi.publishMods(folder, loader)
      setSaved({ mods: (await hostApi.getGroupInfo()).mods })
    })
  }
  const follow = () =>
    run(async () => {
      await hostApi.followModpack(modpackLink)
      setSaved({ mods: (await hostApi.getGroupInfo()).mods })
    })
  const remove = () =>
    run(async () => {
      await hostApi.removeMods()
      setSaved({ mods: undefined })
    })

  return (
    <>
      <ListGroup title="Mods" hasFields={isOwner}>
        <InfoRow label="No grupo" value={describeMods(mods)} />
        {isOwner && (
          <>
            <SelectRow label="Tipo" value={loader} options={LOADER_OPTIONS} onChange={(chosen) => setLoader(chosen as ModLoader)} />
            <ActionRow
              label={isSending ? 'Enviando mods...' : 'Escolher pasta do modpack'}
              icon={faFileArrowUp}
              isDisabled={isDisabled || isSending}
              onClick={() => void send()}
            />
            <TextFieldRow label="Modpack" value={modpackLink} placeholder="Link do CurseForge" onChange={setModpackLink} />
            <ActionRow
              label={isSending ? 'Enviando mods...' : 'Seguir modpack'}
              icon={faLink}
              isDisabled={isDisabled || isSending || modpackLink.trim() === ''}
              onClick={() => void follow()}
            />
            <TransferSlot isActive={isSending} progress={progress} />
            {mods && (
              <ConfirmAction
                label="Remover mods"
                icon={faTrash}
                warning="O grupo volta a jogar sem mods."
                confirmLabel="Remover mods"
                isDisabled={isDisabled || isSending}
                onConfirm={() => void remove()}
              />
            )}
          </>
        )}
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
