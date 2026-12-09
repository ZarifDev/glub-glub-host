import { faCircleUp } from '@fortawesome/free-solid-svg-icons'
import { ActionRow } from '../action-row/ActionRow'

interface UpdateRowProps {
  isBlocked: boolean
  onInstall: () => void
}

export function UpdateRow({ isBlocked, onInstall }: UpdateRowProps) {
  return (
    <ActionRow
      label="Atualizar o app"
      detail={isBlocked ? 'Depois de parar' : undefined}
      icon={faCircleUp}
      tone="success"
      isDisabled={isBlocked}
      onClick={onInstall}
    />
  )
}
