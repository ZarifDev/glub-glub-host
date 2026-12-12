import { faDownload } from '@fortawesome/free-solid-svg-icons'
import { useEffect } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useAsyncAction } from '../../hooks/use-async-action'

const RECHECK_INTERVAL_MS = 5_000

interface RadminSetupScreenProps {
  onRecheck: () => void
  onSkip: () => void
}

export function RadminSetupScreen({ onRecheck, onSkip }: RadminSetupScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(() => {
    const interval = setInterval(onRecheck, RECHECK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [onRecheck])

  return (
    <StepScreen
      title="Radmin VPN"
      description="Para jogar, precisamos dele"
      actions={
        <>
          <ErrorMessage message={errorMessage} />
          <Button label={isBusy ? 'Baixando' : 'Baixar Radmin'} icon={faDownload} isBusy={isBusy} onClick={() => void run(() => hostApi.installRadmin())} />
          <Button label="Já tenho" variant="secondary" isDisabled={isBusy} onClick={onSkip} />
        </>
      }
    />
  )
}
