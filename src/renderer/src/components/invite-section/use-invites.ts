import { useCallback, useState } from 'react'
import type { StoredRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { invitesKey } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'

/** The invites still unanswered, and sending one or sending it again. */
export function useInvites(group: StoredRepo) {
  const [reloadCount, setReloadCount] = useState(0)
  // reloadCount changes the loader identity, which makes the hook load again.
  const loadInvites = useCallback(() => hostApi.listInvites(), [reloadCount])
  const { value: invites, errorMessage: invitesError } = useLoadedValue(loadInvites, { cacheKey: invitesKey(group) })
  const [login, setLogin] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()

  const runAndReload = (task: () => Promise<void>) =>
    run(async () => {
      await task()
      setReloadCount((count) => count + 1)
    })
  const reinvite = (pendingLogin: string) => runAndReload(() => hostApi.reinvite(pendingLogin))
  const invite = () =>
    runAndReload(async () => {
      await hostApi.addMember(login.trim())
      setLogin('')
    })

  return { invites, invitesError, login, setLogin, invite, reinvite, isBusy, errorMessage }
}
