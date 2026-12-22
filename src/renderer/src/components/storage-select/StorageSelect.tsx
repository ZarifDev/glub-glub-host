import { useState } from 'react'
import type { Group, LocalProfile, StorageKind } from '../../../../shared/contract'
import { accountOfKind, storageKindOf } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ConfirmDialog } from '../confirm-action/ConfirmDialog'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'
import { STORAGE_LABELS, STORAGE_OPTIONS } from './storage-options'

interface StorageSelectProps {
  group: Group
  profile: LocalProfile
  isEditable: boolean
  onRequestLogin: (kind: StorageKind) => void
  onMoved: () => void
}

/** Moves the whole group, so it asks first and needs the account of the other place. */
export function StorageSelect({ group, profile, isEditable, onRequestLogin, onMoved }: StorageSelectProps) {
  const current = storageKindOf(group)
  const [chosen, setChosen] = useState<StorageKind>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const choose = (value: string) => {
    const kind = value as StorageKind
    if (accountOfKind(profile, kind)) setChosen(kind)
    else onRequestLogin(kind)
  }
  const move = (kind: StorageKind) => {
    setChosen(undefined)
    void run(async () => {
      await hostApi.moveGroup(group, kind)
      onMoved()
    })
  }
  return (
    <div>
      <SelectRow label="Guardar em" value={current} options={STORAGE_OPTIONS} isDisabled={!isEditable || isBusy} onChange={choose} />
      <ErrorMessage message={errorMessage} />
      {chosen && (
        <ConfirmDialog
          title={`Mudar para o ${STORAGE_LABELS[chosen]}?`}
          warning={`Cada membro precisa de uma conta de lá e do seu aceite. Escolha os operadores de novo. O ${STORAGE_LABELS[current]} guarda a cópia de hoje.`}
          confirmLabel="Mudar"
          onConfirm={() => move(chosen)}
          onCancel={() => setChosen(undefined)}
        />
      )}
    </div>
  )
}
