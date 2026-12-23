import { faCheck, faShareNodes } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { useCopy } from '../../hooks/use-copy'
import { CopyFeedback } from '../copy-feedback/CopyFeedback'
import { IconButton } from '../icon-button/IconButton'
import './invite-button.css'

/** Stays in the corner of the window while the page under it scrolls. */
export function InviteButton() {
  const { isCopied, errorMessage: copyError, copy } = useCopy()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const copyInvite = () => run(async () => copy(await hostApi.readInviteCode()))
  return (
    <div className="invite-button copy-anchor">
      <span className="copy-target">
        <IconButton variant="prominent" icon={isCopied ? faCheck : faShareNodes} label="Copiar convite" isDisabled={isBusy} onClick={() => void copyInvite()} />
      </span>
      <CopyFeedback isCopied={isCopied} hasFailed={Boolean(errorMessage ?? copyError)} />
    </div>
  )
}
