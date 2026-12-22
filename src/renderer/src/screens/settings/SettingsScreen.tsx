import { faFlag, faStopwatch, faFileLines, faFolderOpen, faRotateLeft } from '@fortawesome/free-solid-svg-icons'
import type { LocalProfile, StorageAccount, StorageKind, UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { BackupLimitSelect } from '../../components/backup-limit-select/BackupLimitSelect'
import { AppUpdate } from '../../components/app-update/AppUpdate'
import { AccountRows } from '../../components/account-rows/AccountRows'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { InfoRow } from '../../components/info-row/InfoRow'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ProfileSection } from '../../components/profile-section/ProfileSection'
import { Screen } from '../../components/screen/Screen'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import type { useChunkDiagnosis } from '../../hooks/use-chunk-diagnosis'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'

const NOT_FOUND_LABEL = 'Não encontrada'

const loadAppVersion = () => hostApi.getAppVersion()

interface SettingsScreenProps {
  account: StorageAccount
  /** Only a group has something to diagnose. */
  diagnosis?: ReturnType<typeof useChunkDiagnosis>
  profile: LocalProfile
  update: UpdateState
  isSessionActive: boolean
  onAccountSwitched: () => void
  onRequestLogin: (kind: StorageKind) => void
  onBack: () => void
}

export function SettingsScreen({ diagnosis, account, profile, update, isSessionActive, onAccountSwitched, onRequestLogin, onBack }: SettingsScreenProps) {
  const { settings } = profile
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { value: appVersion } = useLoadedValue(loadAppVersion)
  const switchAccount = (kind: StorageKind) =>
    run(async () => {
      await hostApi.logout(kind)
      onAccountSwitched()
    })
  return (
    <Screen title="Ajustes" onBack={onBack}>
      <ProfileSection profile={profile} login={account.login} />
      <AccountRows profile={profile} isDisabled={isSessionActive || isBusy} onSwitch={(kind) => void switchAccount(kind)} onRequestLogin={onRequestLogin} />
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
      <ListGroup title="Backups" hasFields>
        <ActionRow
          label="Pasta dos backups"
          detail={settings.backupsDir ?? 'Padrão'}
          icon={faFolderOpen}
          isDisabled={isBusy}
          onClick={() => void run(() => hostApi.pickBackupsFolder())}
        />
        {settings.backupsDir && <ActionRow label="Usar a pasta padrão" icon={faRotateLeft} isDisabled={isBusy} onClick={() => void run(() => hostApi.resetBackupsFolder())} />}
        <BackupLimitSelect limit={settings.backupLimit} />
      </ListGroup>
      <ListGroup title="App">
        <ToggleRow label="Abrir com o Windows" isOn={settings.opensAtLogin} onChange={(isOn) => void run(() => hostApi.setOpensAtLogin(isOn))} />
        <InfoRow label="Versão" value={appVersion} />
        <AppUpdate update={update} isBlocked={isSessionActive} />
        {diagnosis && (diagnosis.record || diagnosis.isBusy) && (
          <ActionRow
            label={diagnosis.isBusy ? 'Diagnóstico em curso' : 'Diagnosticar chunks'}
            detail="JFR · 60 s"
            icon={faStopwatch}
            isBusy={diagnosis.isBusy}
            onClick={() => void diagnosis.record?.()}
          />
        )}
        {diagnosis?.mark && (
          <ActionRow label="Marcar travada" detail={String(diagnosis.marks)} icon={faFlag} onClick={diagnosis.mark} />
        )}
        {diagnosis?.report && <InfoRow label="Salvo nos registros" value={diagnosis.report} />}
        <ActionRow label="Abrir registros" icon={faFileLines} trailingIcon={faFolderOpen} onClick={() => void run(() => hostApi.openLogsFolder())} />
      </ListGroup>
      <ErrorMessage message={diagnosis?.errorMessage ?? errorMessage} />
    </Screen>
  )
}
