import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import { ListGroup } from '../list-group/ListGroup'
import { SelectRow } from '../select-row/SelectRow'

const TITLE = 'Quem pode entrar?'
const NICK_NOTE = 'Use o mesmo nick em todo PC'
const ONLINE_MODE_OPTIONS = [
  { value: 'true', label: 'Contas oficiais' },
  { value: 'false', label: 'Por nick' }
]

interface OnlineModeRowProps {
  groupInfo: GroupInfoState
  isEditable: boolean
}

/** Online mode goes to every host through the group settings; offline mode ties inventories to nicks. */
export function OnlineModeRow({ groupInfo: { info, update }, isEditable }: OnlineModeRowProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const change = (isOnlineMode: boolean) =>
    run(async () => {
      await hostApi.setOnlineMode(isOnlineMode)
      update({ isOnlineMode })
    })

  return (
    <>
      <ListGroup title={TITLE} hasFields>
        <SelectRow
          label={TITLE}
          isLabelHidden
          value={info ? String(info.isOnlineMode) : undefined}
          options={ONLINE_MODE_OPTIONS}
          isDisabled={!isEditable || isBusy}
          onChange={(chosen) => void change(chosen === 'true')}
        />
        {info?.isOnlineMode === false && <InfoRow label={NICK_NOTE} />}
      </ListGroup>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
