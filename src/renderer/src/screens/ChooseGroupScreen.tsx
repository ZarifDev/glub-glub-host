import { faChevronRight, faKey, faPlus } from '@fortawesome/free-solid-svg-icons'
import { ActionRow } from '../components/ActionRow'
import { Group } from '../components/Group'

interface ChooseGroupScreenProps {
  onChooseJoin: () => void
  onChooseCreate: () => void
}

export function ChooseGroupScreen({ onChooseJoin, onChooseCreate }: ChooseGroupScreenProps) {
  return (
    <main className="screen">
      <h1 className="title">Seu grupo</h1>
      <Group>
        <ActionRow label="Entrar com convite" icon={faKey} trailingIcon={faChevronRight} onClick={onChooseJoin} />
        <ActionRow label="Criar grupo" icon={faPlus} trailingIcon={faChevronRight} onClick={onChooseCreate} />
      </Group>
    </main>
  )
}
