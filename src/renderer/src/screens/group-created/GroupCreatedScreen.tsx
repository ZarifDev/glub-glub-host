import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { Button } from '../../components/button/Button'
import { CopyFeedback } from '../../components/copy-feedback/CopyFeedback'
import { StepScreen } from '../../components/step-screen/StepScreen'
import { useCopy } from '../../hooks/use-copy'

interface GroupCreatedScreenProps {
  inviteCode: string
  onContinue: () => void
}

export function GroupCreatedScreen({ inviteCode, onContinue }: GroupCreatedScreenProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  return (
    <StepScreen
      title="Servidor criado"
      errorMessage={errorMessage}
      actions={
        <>
          <div className="copy-anchor">
            <Button label="Copiar código" icon={isCopied ? faCheck : faCopy} onClick={() => void copy(inviteCode)} />
            <CopyFeedback isCopied={isCopied} />
          </div>
          <Button label="Continuar" variant="secondary" onClick={onContinue} />
        </>
      }
    />
  )
}
