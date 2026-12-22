import { faDownload } from '@fortawesome/free-solid-svg-icons'
import { ActionRow } from '../action-row/ActionRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { useModsUpdate } from './use-mods-update'

/** Shows up only when there is something newer than what the group has. */
export function ModsUpdateRow({ revision, onApplied }: { revision: string; onApplied: () => Promise<void> }) {
  const { update, apply, isBusy, errorMessage } = useModsUpdate(revision, onApplied)

  return (
    <>
      <ErrorMessage message={errorMessage} />
      {update && (
        <ActionRow
          label={isBusy ? 'Atualizando mods' : 'Atualizar mods'}
          detail={update.version}
          icon={faDownload}
          tone="success"
          isBusy={isBusy}
          onClick={() => void apply()}
        />
      )}
    </>
  )
}
