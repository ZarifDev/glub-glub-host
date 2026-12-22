import { faRotateRight, faUserPlus } from '@fortawesome/free-solid-svg-icons'
import type { StoredRepo, StorageKind } from '../../../../shared/contract'
import { storageKindOf } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { inviteCodeKey } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { ActionRow } from '../action-row/ActionRow'
import { Avatar } from '../avatar/Avatar'
import { Button } from '../button/Button'
import { CopyRow } from '../copy-row/CopyRow'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { ListGroup } from '../list-group/ListGroup'
import { LoadedContent } from '../loaded-content/LoadedContent'
import { TextFieldRow } from '../text-field-row/TextFieldRow'
import { useInvites } from './use-invites'

const HIDDEN_CODE = 'Copiar'
const LOGIN_LABELS: Record<StorageKind, string> = { github: 'Login do GitHub', 'google-drive': 'E-mail do Google' }
const loadInviteCode = () => hostApi.readInviteCode()

export function InviteSection({ group }: { group: StoredRepo }) {
  const storage = storageKindOf(group)
  const { value: inviteCode, errorMessage: codeError } = useLoadedValue(loadInviteCode, { cacheKey: inviteCodeKey(group) })
  const { invites, invitesError, login, setLogin, invite, reinvite, isBusy, errorMessage } = useInvites(group)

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
      <LoadedContent value={invites?.length ? invites : undefined}>
        {(sent) => (
          <ListGroup title="Convites pendentes">
            {sent.map((pending) => (
              <ActionRow
                key={pending.login}
                leading={<Avatar login={pending.login} />}
                label={pending.login}
                detail={pending.isExpired ? 'Expirado' : 'Pendente'}
                trailingIcon={faRotateRight}
                isDisabled={isBusy}
                onClick={() => void reinvite(pending.login)}
              />
            ))}
          </ListGroup>
        )}
      </LoadedContent>
    </>
  )
}
