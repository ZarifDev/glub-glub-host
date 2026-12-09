import { faCircleUp } from '@fortawesome/free-solid-svg-icons'
import { ListRow } from '../list-row/ListRow'

interface UpdateRowProps {
  isBlocked: boolean
  onInstall: () => void
}

export function UpdateRow({ isBlocked, onInstall }: UpdateRowProps) {
  return (
    <ListRow
      label="Nova versão"
      icon={faCircleUp}
      value={isBlocked ? 'Depois de parar' : undefined}
      action={isBlocked ? undefined : 'Atualizar'}
      isDisabled={isBlocked}
      onClick={onInstall}
    />
  )
}
