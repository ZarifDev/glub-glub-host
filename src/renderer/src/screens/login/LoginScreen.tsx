import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import { faArrowUpRightFromSquare, faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useEffect } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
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
import { useGoogleLogin } from './use-google-login'

const GITHUB_SIGNUP_URL = 'https://github.com/signup'
const OFFERED_KINDS: StorageKind[] = isDriveOffered ? ['github', 'google-drive'] : ['github']
const DESCRIPTIONS: Record<StorageKind, string> = { github: 'Entre com uma conta do GitHub', 'google-drive': 'Entre com uma conta do Google' }
const CHOICE_DESCRIPTION = 'Onde o mundo vai ficar?'

interface LoginScreenProps {
  /** Only this account will do; without it the person chooses. */
  kind?: StorageKind
  onLoggedIn: () => void
  onBack?: () => void
}

export function LoginScreen({ kind, onLoggedIn, onBack }: LoginScreenProps) {
  const { phase, deviceLogin, errorMessage, start, cancel, openGitHub } = useDeviceLogin(onLoggedIn)
  const google = useGoogleLogin(onLoggedIn)
  const { isCopied, errorMessage: copyErrorMessage, copy } = useCopy()
  const userCode = deviceLogin?.userCode
  const kinds = kind ? [kind] : OFFERED_KINDS
  const isChoice = kinds.length > 1

  useEffect(() => {
    if (userCode) void copy(userCode)
  }, [userCode])

  if (google.isWaiting) {
    return (
      <StepScreen
        title="Continue no navegador"
        description="Permita o acesso ao seu Drive. Se aparecer um aviso, toque em Avançado."
        actions={<Button label="Cancelar" variant="danger-secondary" onClick={() => void google.cancel()} />}
      />
    )
  }
  if (!deviceLogin) {
    return (
      <StepScreen
        title={kind ? 'Entrar' : 'Bem-vindo'}
        description={isChoice ? CHOICE_DESCRIPTION : DESCRIPTIONS[kinds[0]]}
        actions={
          <>
            <ErrorMessage message={errorMessage ?? google.errorMessage} />
            {kinds.includes('github') && (
              <>
                <Button label={isChoice ? 'GitHub' : errorMessage ? 'Tentar de novo' : 'Entrar'} icon={isChoice ? faGithub : undefined} isBusy={phase === 'starting'} onClick={() => void start()} />
                {!isChoice && <Button label="Criar conta" variant="secondary" isDisabled={phase === 'starting'} onClick={() => void hostApi.openExternal(GITHUB_SIGNUP_URL)} />}
              </>
            )}
            {kinds.includes('google-drive') && <Button label="Google Drive" icon={faGoogleDrive} isDisabled={phase === 'starting'} onClick={() => void google.start()} />}
            {onBack && <Button label="Voltar" variant="secondary" isDisabled={phase === 'starting'} onClick={onBack} />}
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
