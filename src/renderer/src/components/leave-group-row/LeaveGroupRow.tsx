import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import { useConfirmation } from '../../hooks/use-confirmation'
import { ListRow } from '../list-row/ListRow'

interface LeaveGroupRowProps {
  isDisabled: boolean
  onLeave: () => void
}

export function LeaveGroupRow({ isDisabled, onLeave }: LeaveGroupRowProps) {
  const { isArmed, arm, disarm } = useConfirmation()
  const confirmLeave = () => {
    disarm()
    onLeave()
  }
  return (
    <ListRow
      label={isArmed ? 'Confirmar saída' : 'Sair do grupo'}
      icon={faRightFromBracket}
      iconTone="danger"
      labelTone="danger"
      isDisabled={isDisabled}
      onClick={isArmed ? confirmLeave : arm}
    />
  )
}
