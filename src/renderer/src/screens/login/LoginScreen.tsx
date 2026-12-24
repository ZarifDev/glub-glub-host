import { faGithub, faGoogleDrive } from '@fortawesome/free-brands-svg-icons'
import { faArrowUpRightFromSquare, faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useRef } from 'react'
import type { StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { skipMouseFocus } from '../../components/button/skip-mouse-focus'
import { CopyFeedback } from '../../components/copy-feedback/CopyFeedback'
import { MorphIcon } from '../../components/morph-icon/MorphIcon'
import { DRIVE_SOON_LABEL } from '../../components/storage-select/storage-options'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useCopy } from '../../hooks/use-copy'
import './login-screen.css'
import { useDeviceLogin } from './use-device-login'
import { useGoogleLogin } from './use-google-login'

const MINECRAFT_EULA_URL = 'https://aka.ms/MinecraftEULA'
const GITHUB_SIGNUP_URL = 'https://github.com/signup'
const OFFERED_KINDS: StorageKind[] = isDriveOffered ? ['github', 'google-drive'] : ['github']
const CHOICE_DESCRIPTION = 'Onde salvar o mundo'

interface LoginScreenProps {
  /** Only this account will do; without it the person chooses. */
  kind?: StorageKind
  /** A click already asked for this account, so the sign-in begins by itself. */
  isRequested?: boolean
  /** An old sign-in, renewed once for the permission to delete. */
  isRenewal?: boolean
  onLoggedIn: () => void
  onBack?: () => void
}

export function LoginScreen({ kind, isRequested, isRenewal, onLoggedIn, onBack }: LoginScreenProps) {
  const { phase, deviceLogin, errorMessage, start, cancel, openGitHub } = useDeviceLogin(onLoggedIn)
  const google = useGoogleLogin(onLoggedIn)
  const { isCopied, errorMessage: copyErrorMessage, copy } = useCopy()
  const userCode = deviceLogin?.userCode
  const kinds = kind ? [kind] : OFFERED_KINDS
  const isChoice = kinds.length > 1

  const hasStarted = useRef(false)
  useEffect(() => {
    if (!isRequested || hasStarted.current) return
    hasStarted.current = true
    void (kind === 'google-drive' ? google.start() : start())
  }, [])
  // Giving up on a sign-in that began by itself leaves it, instead of offering to begin again.
  const abandon = async (cancelSignIn: () => Promise<void>) => {
    await cancelSignIn()
    if (isRequested) onBack?.()
  }

  useEffect(() => {
    if (userCode) void copy(userCode)
  }, [userCode])

  if (google.isWaiting) {
    return (
      <StepScreen
        key="browser"
        title="Veja o navegador"
        actions={<Button label="Cancelar" variant="danger-secondary" onClick={() => void abandon(google.cancel)} />}
      />
    )
  }
  if (!deviceLogin) {
    return (
      <StepScreen
        key="account"
        title={kind ? 'Entrar' : 'Bem-vindo'}
        description={isChoice ? CHOICE_DESCRIPTION : undefined}
        onBack={phase === 'starting' ? undefined : onBack}
        errorMessage={errorMessage ?? google.errorMessage}
        note={
          <p className="login-consent">
            Ao entrar, você aceita o EULA do Minecraft
            <button className="login-consent-link" type="button" onMouseDown={skipMouseFocus} onClick={() => void hostApi.openExternal(MINECRAFT_EULA_URL)}>
              Ler
            </button>
          </p>
        }
        actions={
          <>
            {kinds.includes('github') && (
              <>
                <Button label={isChoice ? 'GitHub' : errorMessage ? 'Tentar de novo' : 'Entrar com GitHub'} icon={faGithub} isBusy={phase === 'starting'} onClick={() => void start()} />
                {!isChoice && <Button label="Criar conta" variant="secondary" isDisabled={phase === 'starting'} onClick={() => void hostApi.openExternal(GITHUB_SIGNUP_URL)} />}
              </>
            )}
            {kinds.includes('google-drive') && <Button label="Google Drive" icon={faGoogleDrive} isDisabled={phase === 'starting'} onClick={() => void google.start()} />}
            {!kind && !isDriveOffered && <Button label={DRIVE_SOON_LABEL} icon={faGoogleDrive} variant="neutral-secondary" isDisabled />}
          </>
        }
      />
    )
  }
  return (
    <StepScreen
      key="code"
      title="Cole o código"
      description={isRenewal ? 'Só desta vez, para poder excluir' : 'Cole no navegador'}
      errorMessage={copyErrorMessage}
      actions={
        <>
          <Button label="Abrir GitHub" icon={faArrowUpRightFromSquare} onClick={openGitHub} />
          <Button label="Cancelar" variant="danger-secondary" onClick={() => void abandon(cancel)} />
        </>
      }
    >
      <div className="login-code-control copy-anchor">
        <button className="login-code" type="button" aria-label="Copiar código" onMouseDown={skipMouseFocus} onClick={() => void copy(deviceLogin.userCode)}>
          <span className="login-code-text">{deviceLogin.userCode}</span>
          <span className="login-code-icon" data-copied={isCopied || undefined}>
            <MorphIcon icon={isCopied ? faCheck : faCopy} />
          </span>
        </button>
        <CopyFeedback isCopied={isCopied} />
      </div>
    </StepScreen>
  )
}
