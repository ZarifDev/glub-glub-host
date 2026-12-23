import { faBoxArchive, faCloud, faFloppyDisk, faFolderOpen, faRotateLeft } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { BackupEntry, LocalSettings, WorldRepo } from '../../../../shared/contract'
import { repoKey } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../action-row/ActionRow'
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

const backupLabel = ({ createdAt, name, bytes }: BackupEntry): string =>
  `${createdAt ? `Cópia de ${formatMoment(createdAt)}` : name} (${formatMegabytes(bytes)} MB)`

export function BackupsSection({ group, settings }: { group: WorldRepo; settings: LocalSettings }) {
  const { value, errorMessage } = useLoadedValue(loadBackups, { cacheKey: backupsKey(group) })
  const deletion = useAsyncAction()
  const folder = useAsyncAction()

  const drop = (name: string) =>
    updateCached<BackupEntry[]>(backupsKey(group), (backups) => backups.filter((backup) => backup.location !== 'local' || backup.name !== name))
  const remove = async (name: string) => ((await deletion.run(() => hostApi.deleteLocalBackup(group, name))) ? () => drop(name) : undefined)

  return (
    <>
      <ListGroup title="Backups">
        <BackupLimitSelect limit={settings.backupLimit} />
        <ActionRow label="Pasta dos backups" hint="Escolhe onde os backups ficam neste PC" trailingIcon={faFolderOpen} detail={settings.backupsDir ?? 'Padrão'} isDisabled={folder.isBusy} onClick={() => void folder.run(() => hostApi.pickBackupsFolder())} />
        {settings.backupsDir && <ActionRow label="Usar a pasta padrão" hint="Volta a guardar na pasta do servidor" trailingIcon={faRotateLeft} isDisabled={folder.isBusy} onClick={() => void folder.run(() => hostApi.resetBackupsFolder())} />}
        <ErrorMessage message={folder.errorMessage} />
      </ListGroup>
      <LoadedContent value={value} errorMessage={errorMessage}>
        {(backups) => {
          const local = backups.filter((backup) => backup.location === 'local')
          const cloud = backups.filter((backup) => backup.location === 'cloud')
          if (local.length + cloud.length === 0) return <StatePanel icon={faBoxArchive} tone="muted" title="Nenhum backup" />
          return (
            <>
              {local.length > 0 && (
                <ListGroup title="Neste PC" isPlain>
                  {local.map((backup) => (
                    <RemovableRow
                      key={backup.name}
                      removalKey={`${repoKey(group)}/${backup.name}`}
                      name={backupLabel(backup)}
                      icon={faFloppyDisk}
                      tone="accent"
                      warning="Não dá para recuperar."
                      confirmLabel="Apagar backup"
                      isDisabled={deletion.isBusy}
                      onRemove={() => remove(backup.name)}
                    />
                  ))}
                </ListGroup>
              )}
              {cloud.length > 0 && (
                <ListGroup title="Na nuvem" isPlain>
                  {cloud.map((backup) => (
                    <InfoRow key={backup.name} label={<><FontAwesomeIcon icon={faCloud} />{backupLabel(backup)}</>} />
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
