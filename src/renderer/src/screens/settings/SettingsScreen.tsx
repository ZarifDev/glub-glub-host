import { faCircleUp, faFileLines, faFolderOpen, faRightLeft } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { GitHubAccount, LocalSettings, UpdateState } from '../../../../shared/contract'
import { MAX_BACKUP_LIMIT, MAX_SYNC_INTERVAL_MINUTES, MIN_BACKUP_LIMIT, MIN_SYNC_INTERVAL_MINUTES } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Avatar } from '../../components/avatar/Avatar'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import { UpdateRow } from '../../components/update-row/UpdateRow'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const NOT_FOUND_LABEL = 'Não encontrada'

const rangeOptions = (min: number, max: number, unit = '') =>
  Array.from({ length: max - min + 1 }, (_, index) => {
    const value = String(min + index)
    return { value, label: `${value}${unit}` }
  })

const BACKUP_LIMIT_OPTIONS = rangeOptions(MIN_BACKUP_LIMIT, MAX_BACKUP_LIMIT)
const SYNC_INTERVAL_OPTIONS = rangeOptions(MIN_SYNC_INTERVAL_MINUTES, MAX_SYNC_INTERVAL_MINUTES, ' min')

const loadAppVersion = () => hostApi.getAppVersion()

const updateCheckLabel = (hasUpdate: boolean | undefined, phase: UpdateState['phase']): string | undefined => {
  if (phase === 'downloading') return 'Baixando'
  if (hasUpdate === undefined) return undefined
  return hasUpdate ? 'Não baixou' : 'Em dia'
}

interface SettingsScreenProps {
  account: GitHubAccount
  settings: LocalSettings
  update: UpdateState
  isSessionActive: boolean
  onAccountSwitched: () => void
  onBack: () => void
}

export function SettingsScreen({ account, settings, update, isSessionActive, onAccountSwitched, onBack }: SettingsScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { value: appVersion } = useLoadedValue(loadAppVersion)
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const checkForUpdate = () => run(async () => setHasUpdate(await hostApi.checkForUpdate()))
  const installUpdate = () => run(() => hostApi.installUpdate())
  const switchAccount = () =>
    run(async () => {
      await hostApi.logout()
      onAccountSwitched()
    })
  return (
    <Screen title="Ajustes" onBack={onBack}>
      <ListGroup title="Conta">
        <InfoRow leading={<Avatar login={account.login} />} label={account.login} />
        <ActionRow label="Trocar de conta" icon={faRightLeft} isDisabled={isSessionActive || isBusy} onClick={() => void switchAccount()} />
      </ListGroup>
      <ListGroup title="Minecraft">
        <ActionRow
          label="Pasta dos mundos"
          detail={settings.savesDir ?? NOT_FOUND_LABEL}
          icon={faFolderOpen}
          isBusy={isBusy}
          isDisabled={isSessionActive}
          onClick={() => void run(() => hostApi.pickMinecraftFolder())}
        />
      </ListGroup>
      <ListGroup title="Sincronização">
        <ToggleRow label="Sincronizar sozinho" isOn={settings.isAutoSyncEnabled} onChange={(isOn) => void run(() => hostApi.setAutoSync(isOn))} />
        <ToggleRow label="Abrir com o Windows" isOn={settings.opensAtLogin} onChange={(isOn) => void run(() => hostApi.setOpensAtLogin(isOn))} />
      </ListGroup>
      <ListGroup hasFields>
        <SelectRow
          label="Verificar a cada"
          value={String(settings.syncIntervalMinutes)}
          options={SYNC_INTERVAL_OPTIONS}
          onChange={(minutes) => void run(() => hostApi.setSyncInterval(Number(minutes)))}
        />
        <SelectRow
          label="Backups guardados"
          value={String(settings.backupLimit)}
          options={BACKUP_LIMIT_OPTIONS}
          onChange={(limit) => void run(() => hostApi.setBackupLimit(Number(limit)))}
        />
      </ListGroup>
      <ListGroup title="App">
        <InfoRow label="Versão" value={appVersion} />
        {update.phase === 'ready' ? (
          <UpdateRow isBlocked={isSessionActive} onInstall={() => void installUpdate()} />
        ) : (
          <ActionRow label="Procurar atualização" detail={updateCheckLabel(hasUpdate, update.phase)} icon={faCircleUp} isBusy={isBusy} onClick={() => void checkForUpdate()} />
        )}
        <ActionRow label="Abrir registros" icon={faFileLines} trailingIcon={faFolderOpen} onClick={() => void run(() => hostApi.openLogsFolder())} />
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </Screen>
  )
}
