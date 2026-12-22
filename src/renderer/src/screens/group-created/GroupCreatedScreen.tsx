import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { Button } from '../../components/button/Button'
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
          <Button
            label={isCopied ? 'Copiado' : 'Copiar código'}
            icon={isCopied ? faCheck : faCopy}
            onClick={() => void copy(inviteCode)}
          />
          <Button label="Continuar" variant="secondary" onClick={onContinue} />
        </>
      }
    />
  )
}
