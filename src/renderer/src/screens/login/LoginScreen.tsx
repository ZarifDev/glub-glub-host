import { faArrowUpRightFromSquare, faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useEffect } from 'react'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { skipMouseFocus } from '../../components/button/skip-mouse-focus'
import { CopyFeedback } from '../../components/copy-feedback/CopyFeedback'
import { MorphIcon } from '../../components/morph-icon/MorphIcon'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { useCopy } from '../../hooks/use-copy'
import './login-screen.css'
import { useDeviceLogin } from './use-device-login'

const GITHUB_SIGNUP_URL = 'https://github.com/signup'

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const { phase, deviceLogin, errorMessage, start, cancel, openGitHub } = useDeviceLogin(onLoggedIn)
  const { isCopied, errorMessage: copyErrorMessage, copy } = useCopy()
  const userCode = deviceLogin?.userCode

  useEffect(() => {
    if (userCode) void copy(userCode)
  }, [userCode])

  if (!deviceLogin) {
    return (
      <StepScreen
        title="Bem-vindo"
        description="Entre com uma conta do GitHub"
        actions={
          <>
            <ErrorMessage message={errorMessage} />
            <Button label={errorMessage ? 'Tentar de novo' : 'Entrar'} isBusy={phase === 'starting'} onClick={() => void start()} />
            <Button label="Criar conta" variant="secondary" isDisabled={phase === 'starting'} onClick={() => void hostApi.openExternal(GITHUB_SIGNUP_URL)} />
          </>
        }
      />
    )
  }
  return (
    <StepScreen
      title="Cole o código"
      actions={
        <>
          <ErrorMessage message={copyErrorMessage} />
          <Button label="Abrir GitHub" icon={faArrowUpRightFromSquare} onClick={openGitHub} />
          <Button label="Cancelar" variant="danger-secondary" onClick={() => void cancel()} />
        </>
      }
    >
      <div className="login-code-control">
        <button className="login-code" type="button" aria-label="Copiar código" onMouseDown={skipMouseFocus} onClick={() => void copy(deviceLogin.userCode)}>
          <span className="login-code-text">{deviceLogin.userCode}</span>
          <span className="login-code-icon" data-copied={isCopied || undefined}>
            <MorphIcon icon={isCopied ? faCheck : faCopy} />
          </span>
        </button>
        <CopyFeedback isCopied={isCopied} placement="after" />
      </div>
    </StepScreen>
  )
}
