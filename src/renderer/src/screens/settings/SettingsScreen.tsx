import { faFlag, faFolderOpen, faStethoscope } from '@fortawesome/free-solid-svg-icons'
import type { LocalProfile, StorageAccount, StorageKind, UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { ActionRow } from '../../components/action-row/ActionRow'
import { AppUpdateRow } from '../../components/app-update/AppUpdateRow'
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
  onRequestLogin: (kind: StorageKind) => void
  /** Only outside a server, where there are no tabs to leave by. */
  onBack?: () => void
}

export function SettingsScreen({ diagnosis, account, profile, update, isSessionActive, onRequestLogin, onBack }: SettingsScreenProps) {
  const { settings } = profile
  const { isBusy, errorMessage, run } = useAsyncAction()
  const { value: appVersion } = useLoadedValue(loadAppVersion)
  return (
    <Screen title="Ajustes" hasSections onBack={onBack}>
      <ProfileSection profile={profile} login={account.login} />
      <AccountRows profile={profile} isDisabled={isSessionActive || isBusy} onRequestLogin={onRequestLogin} />
      <ListGroup title="App">
        <ActionRow
          label="Pasta dos mundos"
          hint="Pasta onde o Minecraft guarda os mundos"
          trailingIcon={faFolderOpen}
          detail={settings.savesDir ?? NOT_FOUND_LABEL}
          isBusy={isBusy}
          isDisabled={isSessionActive}
          onClick={() => void run(() => hostApi.pickMinecraftFolder())}
        />
        <ToggleRow label="Abrir com o Windows" hint="Abre o app quando o PC liga" isOn={settings.opensAtLogin} onChange={(isOn) => void run(() => hostApi.setOpensAtLogin(isOn))} />
        <AppUpdateRow update={update} version={appVersion} isBlocked={isSessionActive} />
        <ActionRow label="Abrir registros" hint="Abre a pasta com o histórico de erros do app" trailingIcon={faFolderOpen} onClick={() => void run(() => hostApi.openLogsFolder())} />
        {diagnosis && (diagnosis.record || diagnosis.isBusy) && (
          <ActionRow
            label={diagnosis.isBusy ? 'Diagnóstico em curso' : 'Diagnosticar chunks'}
            hint="Grava 60 s do servidor para achar travadas"
            detail="JFR de 60 s"
            trailingIcon={faStethoscope}
            isBusy={diagnosis.isBusy}
            onClick={() => void diagnosis.record?.()}
          />
        )}
        {diagnosis?.mark && (
          <ActionRow label="Marcar travada" hint="Clique logo depois de uma travada" trailingIcon={faFlag} detail={String(diagnosis.marks)} onClick={diagnosis.mark} />
        )}
        {diagnosis?.report && <InfoRow label="Salvo nos registros" value={diagnosis.report} />}
      </ListGroup>
      <ErrorMessage message={diagnosis?.errorMessage ?? errorMessage} />
    </Screen>
  )
}
