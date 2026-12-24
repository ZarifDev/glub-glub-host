import { faCheck, faEarthAmericas, faXmark } from '@fortawesome/free-solid-svg-icons'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { OPEN_LAN, START_SERVER } from '../../components/server-actions/opening-actions'
import '../../components/server-actions/server-actions.css'
import './new-server.css'
import type { ServerDraft } from './use-server-draft'

interface NewServerActionsProps {
  draft: ServerDraft
  onCancel: () => void
  /** Until the world was looked at, the way to save goes through it. */
  onChooseWorld?: () => void
}

/** The two ways out of a server being made, in the same place on every tab that has them. */
export function NewServerActions({ draft, onCancel, onChooseWorld }: NewServerActionsProps) {
  const { stage, canCreate } = draft
  const isEditing = stage === 'editing'
  const isCreated = stage === 'created' || stage === 'settled'
  const save = <Button key="main" size="prominent" label={isEditing ? 'Salvar' : 'Criando'} hint="Cria o servidor com estas escolhas" icon={faCheck} isSubmit isBusy={!isEditing} isDisabled={!canCreate} />
  const chooseWorld = <Button key="main" size="prominent" label="Escolher mundo" hint="Semente, modo de jogo e tipo de mapa" icon={faEarthAmericas} isSubmit isDisabled={!canCreate} />
  return (
    <div className="server-actions new-server-actions" inert={!isEditing}>
      {isCreated ? <Button key="main" size="prominent" {...START_SERVER} /> : onChooseWorld ? chooseWorld : save}
      {isCreated ? <Button key="second" size="prominent" {...OPEN_LAN} /> : (
        <Button key="second" size="prominent" label="Cancelar" hint="Volta sem criar" icon={faXmark} variant="danger-secondary" isDisabled={!isEditing} onClick={onCancel} />
      )}
      <div className="new-server-error">
        <ErrorMessage message={draft.errorMessage} />
      </div>
    </div>
  )
}
