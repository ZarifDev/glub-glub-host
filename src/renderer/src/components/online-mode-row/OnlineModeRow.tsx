import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { SelectRow } from '../select-row/SelectRow'

const ONLINE_MODE_OPTIONS = [
  { value: 'true', label: 'Contas oficiais' },
  { value: 'false', label: 'Por nick' }
]

interface OnlineModeRowProps {
  groupInfo: GroupInfoState
  isEditable: boolean
}

/** Goes to every host through the group settings. */
export function OnlineModeRow({ groupInfo: { repo, info, save }, isEditable }: OnlineModeRowProps) {
  const { errorMessage, run } = useAsyncAction()
  const change = (isOnlineMode: boolean) =>
    run(() => save({ isOnlineMode }, () => hostApi.setOnlineMode(repo, isOnlineMode)))

  return (
    <>
      <SelectRow
        label="Quem entra"
        hint="Contas oficiais: só Minecraft original. Por nick: qualquer conta"
        value={info ? String(info.isOnlineMode) : undefined}
        options={ONLINE_MODE_OPTIONS}
        isDisabled={!isEditable}
        onChange={(chosen) => void change(chosen === 'true')}
      />
      <ErrorMessage message={errorMessage} />
    </>
  )
}
