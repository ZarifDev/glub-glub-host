import { faCheck, faShareNodes } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { ErrorMessage } from '../error-message/ErrorMessage'
import { IconButton } from '../icon-button/IconButton'
import './invite-button.css'

export function InviteButton() {
  const { isCopied, errorMessage: copyError, copy } = useCopy()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const copyInvite = () => run(async () => copy(await hostApi.readInviteCode()))
  const showCopyFeedback = isCopied && !isBusy && !errorMessage
  return (
    <div className="invite-action">
      <ErrorMessage message={errorMessage ?? copyError} />
      <div className="invite-copy">
        <IconButton variant="prominent" icon={showCopyFeedback ? faCheck : faShareNodes} label="Copiar o código de convite" isDisabled={isBusy} onClick={() => void copyInvite()} />
        <CopyFeedback isCopied={showCopyFeedback} />
      </div>
    </div>
  )
}
