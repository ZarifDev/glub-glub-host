import { faDownload } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import type { ModsUpdate } from '../../../../shared/contract'
import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { ActionRow } from '../action-row/ActionRow'
import { ErrorMessage } from '../error-message/ErrorMessage'

const CHECK_INTERVAL_MS = 10 * MS_PER_MINUTE

/** Shows up only when there is something newer than what the group has. */
export function ModsUpdateRow({ revision, onApplied }: { revision: string; onApplied: () => Promise<void> }) {
  const [update, setUpdate] = useState<ModsUpdate>()
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(() => {
    let isCurrent = true
    const check = () => {
      hostApi.checkModsUpdate().then(
        (found) => isCurrent && setUpdate(found),
        (error: unknown) => console.warn('Atualização dos mods não conferida', error)
      )
    }
    check()
    const interval = setInterval(check, CHECK_INTERVAL_MS)
    return () => {
      isCurrent = false
      clearInterval(interval)
    }
  }, [revision])

  const apply = () =>
    run(async () => {
      await hostApi.updateMods()
      await onApplied()
      setUpdate(await hostApi.checkModsUpdate())
    })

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
