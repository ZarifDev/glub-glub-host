import { faXmark } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { Group, LocalProfile, StorageKind, TransferProgress } from '../../../../shared/contract'
import { accountOfKind, storageKindOf } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { Button } from '../button/Button'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'
import { TransferBar } from '../transfer-bar/TransferBar'
import { STORAGE_LABELS, STORAGE_OPTIONS } from './storage-options'

interface StorageSectionProps {
  group: Group
  profile: LocalProfile
  isEditable: boolean
  /** Present while the group is being moved. */
  moveProgress?: TransferProgress
  onRequestLogin: (kind: StorageKind) => void
  onMoved: () => void
}

/** Moves the whole group, so it asks first and needs the account of the other place. */
export function StorageSection({ group, profile, isEditable, moveProgress, onRequestLogin, onMoved }: StorageSectionProps) {
  const current = storageKindOf(group)
  const [chosen, setChosen] = useState<StorageKind>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const cancel = useAsyncAction()
  const choose = (value: string) => {
    const kind = value as StorageKind
    if (accountOfKind(profile, kind)) setChosen(kind)
    else onRequestLogin(kind)
  }
  const move = (kind: StorageKind, isOldErased: boolean) => {
    setChosen(undefined)
    void run(async () => {
      const leftover = await hostApi.moveGroup(group, kind, isOldErased)
      onMoved()
      if (leftover) throw new Error(leftover)
    })
  }
  return (
    <>
      <SelectRow label="Guardar em" hint="Onde o mundo, os mods e os backups ficam na nuvem" value={current} options={STORAGE_OPTIONS} isDisabled={!isEditable || isBusy || moveProgress !== undefined} onChange={choose} />
      {moveProgress && (
        <>
          <TransferBar progress={moveProgress} />
          <Button label="Cancelar mudança" icon={faXmark} variant="danger-secondary" isBusy={cancel.isBusy} onClick={() => void cancel.run(() => hostApi.cancelGroupMove())} />
        </>
      )}
      <ErrorMessage message={errorMessage ?? cancel.errorMessage} />
      {chosen && (
        <ConfirmDialog
          title={`Mudar para o ${STORAGE_LABELS[chosen]}?`}
          warning={`Cada membro aceita de novo e os operadores são zerados. Apagar do ${STORAGE_LABELS[current]} não tem volta.`}
          confirmLabel="Mudar e apagar o antigo"
          alternative={{ label: 'Mudar e manter o antigo', onConfirm: () => move(chosen, false) }}
          onConfirm={() => move(chosen, true)}
          onCancel={() => setChosen(undefined)}
        />
      )}
    </>
  )
}
