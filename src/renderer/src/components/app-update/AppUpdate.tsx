import { useState } from 'react'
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

const checkLabel = (hasUpdate: boolean | undefined): string => {
  if (hasUpdate === undefined) return 'Procurar atualizações'
  return hasUpdate ? 'Não baixou' : 'App em dia'
}

/** The app's own update, as a link beside the profile picture: searching, downloading and restarting into it. */
export function AppUpdate({ update, isBlocked }: AppUpdateProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const isReady = update.phase === 'ready'
  const isDownloading = update.phase === 'downloading'
  const check = () => run(async () => setHasUpdate(await hostApi.checkForUpdate()))
  const install = () => run(() => hostApi.installUpdate())

  const label = (): string => {
    if (isReady) return 'Clique para atualizar'
    if (isDownloading) return 'Baixando atualização'
    return isBusy ? 'Procurando' : checkLabel(hasUpdate)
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
        onClick={() => void (isReady ? install() : check())}
      >
        {label()}
      </button>
      <ErrorMessage message={errorMessage} />
    </>
  )
}
