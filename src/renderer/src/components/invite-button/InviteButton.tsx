import { faCheck, faShareNodes } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { IconButton } from '../icon-button/IconButton'
import './invite-button.css'

export function InviteButton() {
  const { isCopied, errorMessage: copyError, copy } = useCopy()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const copyInvite = () => run(async () => copy(await hostApi.readInviteCode()))
  return (
    <div className="invite-action">
      <ErrorMessage message={errorMessage ?? copyError} />
      <IconButton variant="prominent" icon={isCopied ? faCheck : faShareNodes} label={isCopied ? 'Código copiado' : 'Copiar o código de convite'} isDisabled={isBusy} onClick={() => void copyInvite()} />
    </div>
  )
}
