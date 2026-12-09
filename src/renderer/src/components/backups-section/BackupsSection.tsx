import { faCloud, faHardDrive } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { BackupEntry } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { formatMegabytes } from '../../format/format-bytes'
import { formatMoment } from '../../format/format-moment'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ConfirmRow } from '../confirm-row/ConfirmRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { ListRow } from '../list-row/ListRow'

const loadBackups = () => hostApi.listBackups()

const backupLabel = (backup: BackupEntry): string => (backup.createdAt ? formatMoment(backup.createdAt) : backup.name)

export function BackupsSection() {
  const { value: backups, errorMessage } = useLoadedValue(loadBackups)
  const [deletedNames, setDeletedNames] = useState<string[]>([])
  const deletion = useAsyncAction()

  const remove = (name: string) =>
    deletion.run(async () => {
      await hostApi.deleteLocalBackup(name)
      setDeletedNames((deleted) => [...deleted, name])
    })

  if (errorMessage) return <ErrorMessage message={errorMessage} />
  if (!backups || backups.length === 0) return null
  return (
    <>
      <ListGroup title="Backups">
        {backups
          .filter((backup) => !(backup.location === 'local' && deletedNames.includes(backup.name)))
          .map((backup) =>
            backup.location === 'local' ? (
              <ConfirmRow
                key={`local-${backup.name}`}
                icon={faHardDrive}
                label={backupLabel(backup)}
                action={`${formatMegabytes(backup.bytes)} MB`}
                confirmLabel="Apagar este backup"
                isDisabled={deletion.isBusy}
                onConfirm={() => void remove(backup.name)}
              />
            ) : (
              <ListRow key={`github-${backup.name}`} icon={faCloud} label={backupLabel(backup)} value={`${formatMegabytes(backup.bytes)} MB`} />
            )
          )}
      </ListGroup>
      <ErrorMessage message={deletion.errorMessage} />
    </>
  )
}
