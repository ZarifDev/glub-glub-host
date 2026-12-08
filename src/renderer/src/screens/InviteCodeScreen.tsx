import { Button } from '../components/Button'
import { CopyRow } from '../components/CopyRow'
import { Group } from '../components/Group'

interface InviteCodeScreenProps {
  inviteCode: string
  onContinue: () => void
}

export function InviteCodeScreen({ inviteCode, onContinue }: InviteCodeScreenProps) {
  return (
    <main className="screen">
      <h1 className="title">Grupo criado</h1>
      <p className="caption">Use o código se o grupo não aparecer na rede.</p>
      <p className="invite-code">{inviteCode}</p>
      <Group>
        <CopyRow label="Convite" value={inviteCode} shownValue="Copiar" />
      </Group>
      <Button label="Continuar" onClick={onContinue} />
    </main>
  )
}
