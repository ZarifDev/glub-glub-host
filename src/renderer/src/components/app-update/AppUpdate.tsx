import type { UpdateState } from '../../../../shared/contract'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ErrorMessage } from '../error-message/ErrorMessage'
import './app-update.css'
import { useAppUpdate } from './use-app-update'

interface AppUpdateProps {
  update: UpdateState
  /** Restarting while the server is open would cut the world upload, so nothing is offered then. */
  isBlocked: boolean
}

/** The app's own update, as a link beside the profile picture. */
export function AppUpdate({ update, isBlocked }: AppUpdateProps) {
  const { isReady, isWorking, label, notice, errorMessage, act } = useAppUpdate(update)

  if (isReady && isBlocked) return null

  return (
    <>
      <button
        className="app-update motion-reveal"
        type="button"
        data-ready={isReady || undefined}
        disabled={isWorking}
        onMouseDown={skipMouseFocus}
        onClick={act}
      >
        <span className="motion-reveal" key={label}>
          {label}
        </span>
      </button>
      {notice && (
        <span className="app-update-notice motion-reveal" role="status">
          {notice}
        </span>
      )}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
