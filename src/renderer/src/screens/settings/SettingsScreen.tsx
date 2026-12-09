import { faCircleUp, faFileLines, faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { LocalSettings } from '../../../../shared/contract'
import { MAX_BACKUP_LIMIT, MAX_SYNC_INTERVAL_MINUTES, MIN_BACKUP_LIMIT, MIN_SYNC_INTERVAL_MINUTES } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ListRow } from '../../components/list-row/ListRow'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const NOT_FOUND_LABEL = 'Não encontrada'
const ON_OFF_OPTIONS = [
  { value: 'true', label: 'Ligada' },
  { value: 'false', label: 'Desligada' }
]

const rangeOptions = (min: number, max: number, unit = '') =>
  Array.from({ length: max - min + 1 }, (_, index) => {
    const value = String(min + index)
    return { value, label: `${value}${unit}` }
  })

const BACKUP_LIMIT_OPTIONS = rangeOptions(MIN_BACKUP_LIMIT, MAX_BACKUP_LIMIT)
const SYNC_INTERVAL_OPTIONS = rangeOptions(MIN_SYNC_INTERVAL_MINUTES, MAX_SYNC_INTERVAL_MINUTES, ' min')

const loadAppVersion = () => hostApi.getAppVersion()

const updateCheckLabel = (hasUpdate: boolean | undefined): string | undefined =>
  hasUpdate === undefined ? undefined : hasUpdate ? 'Baixando' : 'Em dia'

interface SettingsScreenProps {
  settings: LocalSettings
  isSessionActive: boolean
  onBack: () => void
}

export function SettingsScreen({ settings, isSessionActive, onBack }: SettingsScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { value: appVersion } = useLoadedValue(loadAppVersion)
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const checkForUpdate = () => run(async () => setHasUpdate(await hostApi.checkForUpdate()))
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
      <ListGroup title="Sincronização">
        <SelectRow
          label="Automática"
          value={String(settings.isAutoSyncEnabled)}
          options={ON_OFF_OPTIONS}
          onChange={(chosen) => void run(() => hostApi.setAutoSync(chosen === 'true'))}
        />
        <SelectRow
          label="A cada"
          value={String(settings.syncIntervalMinutes)}
          options={SYNC_INTERVAL_OPTIONS}
          onChange={(minutes) => void run(() => hostApi.setSyncInterval(Number(minutes)))}
        />
        <SelectRow
          label="Iniciar com o Windows"
          value={String(settings.opensAtLogin)}
          options={ON_OFF_OPTIONS}
          onChange={(chosen) => void run(() => hostApi.setOpensAtLogin(chosen === 'true'))}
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
      <ListGroup title="App">
        <ListRow label="Versão" value={appVersion} />
        <ListRow label="Procurar atualização" value={updateCheckLabel(hasUpdate)} icon={faCircleUp} isBusy={isBusy} onClick={() => void checkForUpdate()} />
        <ListRow label="Pasta de logs" icon={faFileLines} trailingIcon={faFolderOpen} onClick={() => void run(() => hostApi.openLogsFolder())} />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
