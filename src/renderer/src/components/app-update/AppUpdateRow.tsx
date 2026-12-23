import { faDownload, faRotateRight } from '@fortawesome/free-solid-svg-icons'
import type { UpdateState } from '../../../../shared/contract'
import { ActionRow } from '../action-row/ActionRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { useAppUpdate } from './use-app-update'

interface AppUpdateRowProps {
  update: UpdateState
  version?: string
  /** Restarting while the server is open would cut the world upload. */
  isBlocked: boolean
}

/** The same update as a settings row, which also tells the version in use. */
export function AppUpdateRow({ update, version, isBlocked }: AppUpdateRowProps) {
  const { isReady, isWorking, label, notice, errorMessage, act } = useAppUpdate(update)
  return (
    <>
      <ActionRow
        label={label}
        hint="Procura e instala versões novas do app"
        detail={notice ?? version}
        trailingIcon={isReady ? faDownload : faRotateRight}
        isBusy={isWorking}
        isDisabled={isReady && isBlocked}
        onClick={act}
      />
      <ErrorMessage message={errorMessage} />
    </>
  )
}
