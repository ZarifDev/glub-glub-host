import { faDownload } from '@fortawesome/free-solid-svg-icons'
import { Button } from '../button/Button'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { useModsUpdate } from './use-mods-update'

/** Shows up only when there is something newer than what the group has. */
export function ModsUpdateButton({ revision, onApplied }: { revision: string; onApplied: () => Promise<void> }) {
  const { update, apply, isBusy, errorMessage } = useModsUpdate(revision, onApplied)

  return (
    <>
      <ErrorMessage message={errorMessage} />
      {update && (
        <Button
          label={isBusy ? 'Atualizando mods' : 'Atualizar mods'}
          hint="Põe no servidor a versão mais nova dos mods"
          icon={faDownload}
          variant="success"
          isBusy={isBusy}
          onClick={() => void apply()}
        />
      )}
    </>
  )
}
