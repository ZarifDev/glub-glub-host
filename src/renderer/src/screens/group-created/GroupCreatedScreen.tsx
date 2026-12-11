import { faCheck, faCopy } from '@fortawesome/free-solid-svg-icons'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { Screen } from '../../components/screen/Screen'
import { useCopy } from '../../hooks/use-copy'
import './group-created-screen.css'

interface GroupCreatedScreenProps {
  inviteCode: string
  onContinue: () => void
}

export function GroupCreatedScreen({ inviteCode, onContinue }: GroupCreatedScreenProps) {
  const { isCopied, errorMessage, copy } = useCopy()
  return (
    <Screen
      title="Grupo criado"
      footer={
        <>
          <ErrorMessage message={errorMessage} />
          <Button
            label={isCopied ? 'Copiado' : 'Copiar código'}
            icon={isCopied ? faCheck : faCopy}
            onClick={() => void copy(inviteCode)}
          />
          <Button label="Continuar" variant="secondary" onClick={onContinue} />
        </>
      }
    >
      <p className="group-created-hint">Amigos na rede do <RadminLink /> veem o grupo sozinhos. Fora dela, mande o código.</p>
      <p className="group-created-code">{inviteCode}</p>
    </Screen>
  )
}
