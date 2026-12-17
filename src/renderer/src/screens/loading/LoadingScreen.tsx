import { faSpinner } from '@fortawesome/free-solid-svg-icons'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { MorphIcon } from '../../components/morph-icon/MorphIcon'
import { Screen } from '../../components/screen/Screen'
import './loading-screen.css'

interface LoadingScreenProps {
  errorMessage?: string
  onRetry: () => void
}

export function LoadingScreen({ errorMessage, onRetry }: LoadingScreenProps) {
  return (
    <Screen
      title=""
      footer={
        errorMessage && (
          <>
            <ErrorMessage message={errorMessage} />
            <Button label="Tentar de novo" onClick={onRetry} />
          </>
        )
      }
    >
      <MorphIcon className="loading-screen-spinner tone-muted" icon={errorMessage ? undefined : faSpinner} isSpinning={!errorMessage} />
    </Screen>
  )
}
