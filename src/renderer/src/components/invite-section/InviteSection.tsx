import { faRotateRight, faUserPlus } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useState } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ActionRow } from '../action-row/ActionRow'
import { Avatar } from '../avatar/Avatar'
import { Button } from '../button/Button'
import { CopyRow } from '../copy-row/CopyRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { TextFieldRow } from '../text-field-row/TextFieldRow'

const HIDDEN_CODE = 'Copiar'
const LOGIN_LABELS: Record<StorageKind, string> = { github: 'Login do GitHub', 'google-drive': 'E-mail do Google' }
const loadInviteCode = () => hostApi.readInviteCode()

export function InviteSection({ storage }: { storage: StorageKind }) {
  const { value: inviteCode, errorMessage: codeError } = useLoadedValue(loadInviteCode)
  const [reloadCount, setReloadCount] = useState(0)
  // reloadCount changes the loader identity, which makes the hook load again.
  const loadInvites = useCallback(() => hostApi.listInvites(), [reloadCount])
  const { value: invites, errorMessage: invitesError } = useLoadedValue(loadInvites)
  const [login, setLogin] = useState('')
  const { isBusy, errorMessage, run } = useAsyncAction()

  const runAndReload = (task: () => Promise<void>) =>
    run(async () => {
      await task()
      setReloadCount((count) => count + 1)
    })
  const invite = () =>
    runAndReload(async () => {
      await hostApi.addMember(login.trim())
      setLogin('')
    })

  return (
    <>
      <ListGroup>
        <CopyRow label="Código de convite" value={inviteCode ?? ''} shownValue={HIDDEN_CODE} />
      </ListGroup>
      <ListGroup title="Convidar" hasFields>
        <TextFieldRow label={LOGIN_LABELS[storage]} value={login} onChange={setLogin} />
      </ListGroup>
      <Button label="Convidar" icon={faUserPlus} isBusy={isBusy} isDisabled={login.trim() === ''} onClick={() => void invite()} />
      <ErrorMessage message={errorMessage ?? codeError ?? invitesError} />
      {invites && invites.length > 0 && (
        <ListGroup title="Convites pendentes">
          {invites.map((pending) => (
            <ActionRow
              key={pending.login}
              leading={<Avatar login={pending.login} />}
              label={pending.login}
              detail={pending.isExpired ? 'Expirado' : 'Pendente'}
              trailingIcon={faRotateRight}
              isDisabled={isBusy}
              onClick={() => void runAndReload(() => hostApi.reinvite(pending.login))}
            />
          ))}
        </ListGroup>
      )}
    </>
  )
}
