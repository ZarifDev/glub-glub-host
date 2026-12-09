import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { Screen } from '../../components/screen/Screen'
import { Spinner } from '../../components/spinner/Spinner'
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
      {!errorMessage && <Spinner className="loading-screen-spinner tone-muted" />}
    </Screen>
  )
}
