import { useEffect, useState } from 'react'
import type { UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { skipMouseFocus } from '../button/skip-mouse-focus'
import { ErrorMessage } from '../error-message/ErrorMessage'
import './app-update.css'

interface AppUpdateProps {
  update: UpdateState
  /** Restarting while the server is open would cut the world upload, so nothing is offered then. */
  isBlocked: boolean
}

// The answer to a search is news for a moment, not the button's name from then on.
const NOTICE_MS = 5_000

/** The app's own update, as a link beside the profile picture: searching, downloading and restarting into it. */
export function AppUpdate({ update, isBlocked }: AppUpdateProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const isReady = update.phase === 'ready'
  const isDownloading = update.phase === 'downloading'
  const check = () => {
    setHasUpdate(undefined)
    void run(async () => setHasUpdate(await hostApi.checkForUpdate()))
  }

  useEffect(() => {
    if (hasUpdate === undefined) return
    const timer = setTimeout(() => setHasUpdate(undefined), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [hasUpdate])
  const install = () => run(() => hostApi.installUpdate())

  const label = (): string => {
    if (isReady) return 'Clique para atualizar'
    if (isDownloading) return 'Baixando atualização'
    return isBusy ? 'Procurando' : 'Procurar atualizações'
  }

  if (isReady && isBlocked) return null

  return (
    <>
      <button
        className="app-update"
        type="button"
        data-ready={isReady || undefined}
        disabled={isBusy || isDownloading}
        onMouseDown={skipMouseFocus}
        onClick={() => (isReady ? void install() : check())}
      >
        {label()}
      </button>
      {/* A newer version that did not arrive by itself is as much news as none. */}
      {hasUpdate !== undefined && !isReady && !isDownloading && (
        <span className="app-update-notice motion-reveal" role="status">
          {hasUpdate ? 'Não baixou' : 'Em dia'}
        </span>
      )}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
