import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ToggleRow } from '../../components/toggle-row/ToggleRow'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { useServerOptions } from './use-server-options'

export function AutoSwitchRow({ groupInfo, canEdit, isSessionActive }: { groupInfo: GroupInfoState; canEdit: boolean; isSessionActive: boolean }) {
  const { options, isDisabled, change, errorMessage } = useServerOptions(groupInfo, canEdit, isSessionActive)
  return (
    <>
      <ToggleRow
        label="Troca automática"
        isOn={options?.isAutoSwitchEnabled ?? false}
        isDisabled={isDisabled}
        onChange={(isAutoSwitchEnabled) => void change({ isAutoSwitchEnabled })}
      />
      <ErrorMessage message={errorMessage} />
    </>
  )
}
