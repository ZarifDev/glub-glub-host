import { useEffect, useState } from 'react'
import type { UpdateState } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'

// The answer to a search is news for a moment, not the button's name from then on.
const NOTICE_MS = 5_000

/** Searching, downloading and restarting into a new version, however it is drawn. */
export function useAppUpdate(update: UpdateState) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const [hasUpdate, setHasUpdate] = useState<boolean>()
  const isReady = update.phase === 'ready'
  const isDownloading = update.phase === 'downloading'

  useEffect(() => {
    if (hasUpdate === undefined) return
    const timer = setTimeout(() => setHasUpdate(undefined), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [hasUpdate])

  const check = () => {
    setHasUpdate(undefined)
    void run(async () => setHasUpdate(await hostApi.checkForUpdate()))
  }
  const label = (): string => {
    if (isReady) return 'Atualizar agora'
    if (isDownloading) return 'Baixando atualização'
    return isBusy ? 'Procurando' : 'Procurar atualizações'
  }
  // A newer version that did not arrive by itself is as much news as none.
  const notice = hasUpdate === undefined || isReady || isDownloading ? undefined : hasUpdate ? 'Não baixou' : 'Em dia'

  return {
    isReady,
    isWorking: isBusy || isDownloading,
    label: label(),
    notice,
    errorMessage,
    act: () => (isReady ? void run(() => hostApi.installUpdate()) : check())
  }
}
