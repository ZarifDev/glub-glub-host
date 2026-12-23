import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import type { StoredRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { inviteCodeKey } from '../../hooks/cache-keys'
import { useCopy } from '../../hooks/use-copy'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { Button } from '../button/Button'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { ErrorMessage } from '../error-message/ErrorMessage'

const loadInviteCode = () => hostApi.readInviteCode()

export function InviteSection({ group }: { group: StoredRepo }) {
  const { value: inviteCode, errorMessage: codeError } = useLoadedValue(loadInviteCode, { cacheKey: inviteCodeKey(group) })
  const { isCopied, errorMessage, copy } = useCopy()

  return (
    <>
      <div className="copy-anchor">
        <Button size="prominent" label="Copiar convite" hint="Código para chamar alguém para o servidor" icon={isCopied ? faCheck : faCopy} isDisabled={!inviteCode} onClick={() => void copy(inviteCode!)} />
        <CopyFeedback isCopied={isCopied} hasFailed={Boolean(errorMessage)} />
      </div>
      <ErrorMessage message={codeError} />
    </>
  )
}
