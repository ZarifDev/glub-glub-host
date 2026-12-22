import { faChevronDown, faChevronUp, faFolderOpen, faSliders } from '@fortawesome/free-solid-svg-icons'
import type { StorageKind } from '../../../../shared/contract'
import { isDriveOffered } from '../../../../shared/google-oauth-app'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { STORAGE_OPTIONS } from '../../components/storage-select/storage-options'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { TransferSlot } from '../../components/transfer-bar/TransferSlot'
import { lastPathSegment } from '../../format/last-path-segment'
import { NEW_REPO_VALUE, repoValue, useGroupDraft } from './use-group-draft'

interface CreateGroupScreenProps {
  initialStorage: StorageKind
  hasAccountFor: (kind: StorageKind) => boolean
  onBack: () => void
  onCreated: (inviteCode: string) => void
}

export function CreateGroupScreen({ initialStorage, hasAccountFor, onBack, onCreated }: CreateGroupScreenProps) {
  const {
    storage, chooseStorage, groupName, setTypedName, existingRepo, existingRepoValue, setExistingRepoValue,
    radminNetwork, setTypedNetwork, radminPassword, setRadminPassword, isAdvancedOpen, setIsAdvancedOpen,
    versions, minecraftVersion, setChosenVersion, repos, worldFolder, pickWorld,
    isComplete, isBusy, errorMessage, create
  } = useGroupDraft({ initialStorage, hasAccountFor, onCreated })

  return (
    <Screen
      title="Novo servidor"
      onBack={onBack}
      onSubmit={() => isComplete && !isBusy && create()}
      footer={
        <>
          <TransferSlot isActive={isBusy} />
          <ErrorMessage message={errorMessage ?? versions.errorMessage ?? repos.errorMessage} />
          <Button label={isBusy ? 'Criando o servidor…' : 'Criar servidor'} isSubmit isBusy={isBusy} isDisabled={!isComplete} />
        </>
      }
    >
      <ListGroup hasFields>
        {isDriveOffered && <SelectRow label="Guardar em" value={storage} options={STORAGE_OPTIONS} isDisabled={isBusy} onChange={chooseStorage} />}
        <TextFieldRow label="Nome" value={groupName} isReadOnly={existingRepo !== undefined} onChange={setTypedName} />
      </ListGroup>
      <ListGroup title="Radmin" hasFields>
        <TextFieldRow label="Rede" value={radminNetwork} onChange={setTypedNetwork} />
        <TextFieldRow label="Senha" value={radminPassword} onChange={setRadminPassword} />
      </ListGroup>
      <ListGroup>
        <ActionRow
          label="Avançado"
          icon={faSliders}
          trailingIcon={isAdvancedOpen ? faChevronUp : faChevronDown}
          onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
        />
      </ListGroup>
      {isAdvancedOpen && (
        <>
          <ListGroup hasFields>
            <SelectRow
              label="Versão"
              value={minecraftVersion ?? ''}
              options={(versions.value ?? []).map((version) => ({ value: version, label: version }))}
              onChange={setChosenVersion}
            />
            <SelectRow
              label="Mundo na nuvem"
              value={existingRepoValue}
              options={[
                { value: NEW_REPO_VALUE, label: 'Novo mundo' },
                ...(repos.value ?? []).map((repo) => ({ value: repoValue(repo), label: repoValue(repo) }))
              ]}
              onChange={setExistingRepoValue}
            />
          </ListGroup>
          <ListGroup>
            <ActionRow
              label="Importar mundo"
              detail={worldFolder ? lastPathSegment(worldFolder) : 'Nenhum'}
              icon={faFolderOpen}
              isDisabled={isBusy}
              onClick={() => void pickWorld()}
            />
          </ListGroup>
        </>
      )}
    </Screen>
  )
}
