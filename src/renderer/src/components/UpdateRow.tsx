import { faCircleUp } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import type { UpdateState } from '../../../shared/contract'
import { InfoActionRow } from './InfoActionRow'

interface UpdateRowProps {
  update: UpdateState
  onInstall: () => void
}

export function UpdateRow({ update, onInstall }: UpdateRowProps) {
  if (update.phase !== 'ready') return null
  return (
    <InfoActionRow
      leading={<FontAwesomeIcon className="row-icon tone-accent" icon={faCircleUp} />}
      label="Atualização pronta"
      actionLabel="Reiniciar"
      onAction={onInstall}
    />
  )
}
