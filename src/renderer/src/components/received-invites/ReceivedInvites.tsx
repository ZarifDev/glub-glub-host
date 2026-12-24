import { useCallback } from 'react'
import type { StoredRepo } from '../../../../shared/contract'
import { MS_PER_MINUTE } from '../../../../shared/initial-states'
import { repoKey } from '../../../../shared/world-repo'
import { hostApi } from '../../app/glub-glub-host'
import { RECEIVED_INVITES_KEY } from '../../hooks/cache-keys'
import { saveCached, updateCached } from '../../hooks/loaded-cache'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useVisibleRefresh } from '../../hooks/use-visible-refresh'
import { Avatar } from '../avatar/Avatar'
import { Button } from '../button/Button'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { InfoRow } from '../info-row/InfoRow'
import '../join-request-card/join-request-card.css'
import { ListGroup } from '../list-group/ListGroup'

const REFRESH_INTERVAL_MS = 2 * MS_PER_MINUTE

/** Servers whose owner let this person in without being asked. */
export function ReceivedInvites({ isDisabled }: { isDisabled?: boolean }) {
  const refresh = useVisibleRefresh(REFRESH_INTERVAL_MS)
  const loadInvites = useCallback(() => hostApi.listReceivedInvites(), [refresh])
  const { value: invites = [] } = useLoadedValue(loadInvites, { cacheKey: RECEIVED_INVITES_KEY })
  const { isBusy, errorMessage, run } = useAsyncAction()
  const without = (invite: StoredRepo) => (shown: StoredRepo[]) => shown.filter((other) => repoKey(other) !== repoKey(invite))
  const decline = (invite: StoredRepo) => run(() => saveCached(RECEIVED_INVITES_KEY, without(invite), () => hostApi.declineInvite(invite)))
  const accept = (invite: StoredRepo) =>
    run(async () => {
      await hostApi.requestJoin(invite)
      updateCached(RECEIVED_INVITES_KEY, without(invite))
    })
  return (
    <>
      {invites.map((invite) => (
        <ListGroup key={repoKey(invite)} title="Convite para entrar">
          <InfoRow leading={<Avatar login={invite.owner} />} label={invite.name} value={invite.owner} />
          <div className="join-request-answers">
            <Button label="Recusar" hint="Tira o convite daqui" variant="danger-secondary" onClick={() => void decline(invite)} />
            <Button label="Entrar" hint="Entra no servidor" isDisabled={isDisabled || isBusy} onClick={() => void accept(invite)} />
          </div>
        </ListGroup>
      ))}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
