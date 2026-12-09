import { faCubes } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { skipMouseFocus } from '../../components/button/skip-mouse-focus'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { IconBadge } from '../../components/icon-badge/IconBadge'
import { Screen } from '../../components/screen/Screen'
import { useAsyncAction } from '../../hooks/use-async-action'
import './welcome-screen.css'

const MINECRAFT_EULA_URL = 'https://aka.ms/MinecraftEULA'

interface WelcomeScreenProps {
  playerName: string
  onAccepted: () => void
}

export function WelcomeScreen({ playerName, onAccepted }: WelcomeScreenProps) {
  const { isBusy, errorMessage, run } = useAsyncAction()
  const accept = () =>
    run(async () => {
      await hostApi.saveProfile({ playerName, hasAcceptedEula: true })
      onAccepted()
    })
  const readEula = () => run(() => hostApi.openExternal(MINECRAFT_EULA_URL))

  return (
    <Screen
      title="Glub Glub Host"
      onSubmit={accept}
      footer={
        <>
          <ErrorMessage message={errorMessage} />
          <Button label="Entrar com GitHub" isSubmit isBusy={isBusy} />
          <p className="welcome-consent">
            Ao continuar, você aceita o EULA do Minecraft
            <button className="welcome-consent-link" type="button" onMouseDown={skipMouseFocus} onClick={() => void readEula()}>
              Ler
            </button>
          </p>
        </>
      }
    >
      <div className="welcome-art">
        <IconBadge icon={faCubes} tone="accent" />
      </div>
    </Screen>
  )
}
