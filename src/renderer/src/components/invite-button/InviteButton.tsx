import { faCheck, faUserPlus } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ErrorMessage } from '../error-message/ErrorMessage'
import './invite-button.css'

export function InviteButton() {
  const { isCopied, errorMessage: copyError, copy } = useCopy()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const copyInvite = () => run(async () => copy(await hostApi.readInviteCode()))
  return (
    <>
      <ErrorMessage message={errorMessage ?? copyError} />
      <button className="invite-button" type="button" title="Copiar o código de convite" disabled={isBusy} onMouseDown={skipMouseFocus} onClick={() => void copyInvite()}>
        <FontAwesomeIcon icon={isCopied ? faCheck : faUserPlus} />
        {isCopied ? 'Copiado' : 'Convidar'}
      </button>
    </>
  )
}
