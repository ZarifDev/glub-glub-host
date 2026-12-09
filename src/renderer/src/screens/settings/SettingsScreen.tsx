import { faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import type { LocalSettings } from '../../../../shared/contract'
import { MAX_BACKUP_LIMIT, MIN_BACKUP_LIMIT } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { useAsyncAction } from '../../hooks/use-async-action'

const NOT_FOUND_LABEL = 'Não encontrada'

const BACKUP_LIMIT_OPTIONS = Array.from({ length: MAX_BACKUP_LIMIT - MIN_BACKUP_LIMIT + 1 }, (_, index) => {
  const limit = String(MIN_BACKUP_LIMIT + index)
  return { value: limit, label: limit }
})

interface SettingsScreenProps {
  settings: LocalSettings
  isSessionActive: boolean
  onBack: () => void
}

export function SettingsScreen({ settings, isSessionActive, onBack }: SettingsScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  return (
    <Screen title="Ajustes" onBack={onBack}>
      <ListGroup title="Minecraft">
        <ListRow
          label="Pasta do Minecraft"
          value={settings.savesDir ?? NOT_FOUND_LABEL}
          trailingIcon={faFolderOpen}
          isBusy={isBusy}
          isDisabled={isSessionActive}
          onClick={() => void run(() => hostApi.pickMinecraftFolder())}
        />
      </ListGroup>
      <ListGroup title="Backups">
        <SelectRow
          label="Manter"
          value={String(settings.backupLimit)}
          options={BACKUP_LIMIT_OPTIONS}
          onChange={(limit) => void run(() => hostApi.setBackupLimit(Number(limit)))}
        />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
