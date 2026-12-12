import { faCircleUp } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { Button } from '../button/Button'
import { ErrorMessage } from '../error-message/ErrorMessage'
import './app-update.css'

interface AppUpdateProps {
  update: UpdateState
  /** Restarting while the server is open would cut the world upload. */
  isBlocked: boolean
}

const checkLabel = (hasUpdate: boolean | undefined): string => {
  if (hasUpdate === undefined) return 'Procurar atualização'
  return hasUpdate ? 'Não baixou' : 'App em dia'
}

/** The app's own update, in the middle of the window's top: searching, downloading and restarting into it. */
export function AppUpdate({ update, isBlocked }: AppUpdateProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const check = () => run(async () => setHasUpdate(await hostApi.checkForUpdate()))
  const install = () => run(() => hostApi.installUpdate())
  return (
    <>
      <div className="app-update">
        {update.phase === 'ready' ? (
          <Button label={isBlocked ? 'Atualizar depois de parar' : 'Atualizar o app'} icon={faCircleUp} variant="success" isDisabled={isBlocked} onClick={() => void install()} />
        ) : (
          <Button
            label={update.phase === 'downloading' ? 'Baixando atualização' : checkLabel(hasUpdate)}
            icon={faCircleUp}
            variant="secondary"
            isBusy={isBusy || update.phase === 'downloading'}
            onClick={() => void check()}
          />
        )}
      </div>
      {/* Outside the box above, whose transform would capture its fixed position. */}
      <ErrorMessage message={errorMessage} />
    </>
  )
}
