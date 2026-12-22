import { faBoxArchive, faHardDrive } from '@fortawesome/free-solid-svg-icons'
import type { BackupEntry, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { BackupLimitSelect } from '../backup-limit-select/BackupLimitSelect'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { LoadedContent } from '../loaded-content/LoadedContent'
import { RemovableRow } from '../removable-row/RemovableRow'
import { StatePanel } from '../state-panel/StatePanel'
import { formatMegabytes } from '../../format/format-bytes'
import { formatMoment } from '../../format/format-moment'
import { useAsyncAction } from '../../hooks/use-async-action'
import { backupsKey } from '../../hooks/cache-keys'
import { updateCached } from '../../hooks/loaded-cache'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const loadBackups = () => hostApi.listBackups()

const backupLabel = (backup: BackupEntry): string => (backup.createdAt ? formatMoment(backup.createdAt) : backup.name)
const backupSize = (backup: BackupEntry): string => `${formatMegabytes(backup.bytes)} MB`

export function BackupsSection({ group, limit }: { group: WorldRepo; limit: number }) {
  const { value, errorMessage } = useLoadedValue(loadBackups, { cacheKey: backupsKey(group) })
  const deletion = useAsyncAction()

  const remove = (name: string) =>
    deletion.run(async () => {
      await hostApi.deleteLocalBackup(group, name)
      updateCached<BackupEntry[]>(backupsKey(group), (backups) => backups.filter((backup) => backup.location !== 'local' || backup.name !== name))
    })

  return (
    <>
      <ListGroup title="Backups" hasFields>
        <BackupLimitSelect limit={limit} />
      </ListGroup>
      <LoadedContent value={value} errorMessage={errorMessage}>
        {(backups) => {
          const local = backups.filter((backup) => backup.location === 'local')
          const cloud = backups.filter((backup) => backup.location === 'cloud')
          if (local.length + cloud.length === 0) return <StatePanel icon={faBoxArchive} tone="muted" title="Nenhum backup" />
          return (
            <>
              {local.length > 0 && (
                <ListGroup title="Neste PC">
                  {local.map((backup) => (
                    <RemovableRow
                      key={backup.name}
                      name={backupLabel(backup)}
                      detail={backupSize(backup)}
                      icon={faHardDrive}
                      tone="muted"
                      warning="O backup é apagado deste PC e não dá para recuperar."
                      confirmLabel="Apagar backup"
                      isDisabled={deletion.isBusy}
                      onRemove={() => void remove(backup.name)}
                    />
                  ))}
                </ListGroup>
              )}
              {cloud.length > 0 && (
                <ListGroup title="Na nuvem">
                  {cloud.map((backup) => (
                    <InfoRow key={backup.name} label={backupLabel(backup)} value={backupSize(backup)} />
                  ))}
                </ListGroup>
              )}
            </>
          )
        }}
      </LoadedContent>
      <ErrorMessage message={deletion.errorMessage} />
    </>
  )
}
