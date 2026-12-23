import { useEffect, useState } from 'react'
import type { ModsUpdate } from '../../../../shared/contract'
import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

const CHECK_INTERVAL_MS = 10 * MS_PER_MINUTE

/** Looks now and then for something newer than what the group has, and applies it when asked. */
export function useModsUpdate(revision: string, onApplied: () => Promise<void>) {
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

  return { update, apply, isBusy, errorMessage }
}
