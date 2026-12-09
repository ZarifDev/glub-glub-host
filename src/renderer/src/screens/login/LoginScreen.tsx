import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { InfoRow } from '../../components/info-row/InfoRow'
import { Screen } from '../../components/screen/Screen'
import { Spinner } from '../../components/spinner/Spinner'
import './login-screen.css'
import { useDeviceLogin } from './use-device-login'

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const { phase, deviceLogin, errorMessage, start, cancel } = useDeviceLogin(onLoggedIn)

  if (!deviceLogin) {
    return (
      <Screen
        title="Entrar"
        footer={
          <>
            <ErrorMessage message={errorMessage} />
            <Button
              label={errorMessage ? 'Tentar de novo' : 'Entrar com GitHub'}
              isBusy={phase === 'starting'}
              onClick={() => void start()}
            />
          </>
        }
      />
    )
  }
  return (
    <Screen
      title="Entrar"
      footer={
        <>
          <Button
            label="Abrir GitHub"
            icon={faArrowUpRightFromSquare}
            onClick={() => void hostApi.openExternal(deviceLogin.verificationUri)}
          />
          <Button label="Cancelar" variant="secondary" onClick={() => void cancel()} />
        </>
      }
    >
      <p className="login-prompt">Código copiado. Abra o GitHub e cole com Ctrl+V</p>
      <p className="login-code">{deviceLogin.userCode}</p>
      <ListGroup>
        <InfoRow label="Aguardando o GitHub" leading={<Spinner className="tone-accent" />} />
      </ListGroup>
    </Screen>
  )
}
