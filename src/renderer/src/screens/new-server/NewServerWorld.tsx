import { faEarthAmericas, faFileImport, faXmark } from '@fortawesome/free-solid-svg-icons'
import type { StorageKind } from '../../../../shared/contract'
import { ActionRow } from '../../components/action-row/ActionRow'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { NewWorldFields } from '../../components/new-world-fields/NewWorldFields'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { STORAGE_LABELS, STORAGE_OPTIONS } from '../../components/storage-select/storage-options'
import { lastPathSegment } from '../../format/last-path-segment'
import { NewServerActions } from './NewServerActions'
import type { ServerDraft } from './use-server-draft'

interface NewServerWorldProps {
  draft: ServerDraft
  hasAccountFor: (kind: StorageKind) => boolean
  onCancel: () => void
}

export function NewServerWorld({ draft, hasAccountFor, onCancel }: NewServerWorldProps) {
  const { storage, chooseStorage, worldFolder, pickWorld, dropWorld, worldError, newWorld, changeNewWorld, create } = draft
  const choose = (value: string) => {
    const kind = value as StorageKind
    if (hasAccountFor(kind)) chooseStorage(kind)
  }
  return (
    <Screen onSubmit={create} page={{ title: 'Mundo', icon: faEarthAmericas, summary: `No ${STORAGE_LABELS[storage]}` }} heroActions={<NewServerActions draft={draft} onCancel={onCancel} />}>
      <ListGroup title="Arquivos">
        <SelectRow label="Guardar em" hint="Onde o mundo, os mods e os backups ficam na nuvem" value={storage} options={STORAGE_OPTIONS} onChange={choose} />
        <ActionRow
          label="Importar mundo"
          hint={worldFolder ? 'Volta a começar um mundo novo' : 'Começa com um mundo deste PC'}
          detail={worldFolder && lastPathSegment(worldFolder)}
          trailingIcon={worldFolder ? faXmark : faFileImport}
          onClick={worldFolder ? dropWorld : pickWorld}
        />
      </ListGroup>
      <ErrorMessage message={worldError} />
      <NewWorldFields chosen={newWorld} isDisabled={worldFolder !== undefined} onChange={changeNewWorld} />
    </Screen>
  )
}
