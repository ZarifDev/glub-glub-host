import { faFileImport, faPlus } from '@fortawesome/free-solid-svg-icons'
import type { StorageKind } from '../../../../shared/contract'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Screen } from '../../components/screen/Screen'
import { SectionToggle } from '../../components/section-toggle/SectionToggle'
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
          <Button label={isBusy ? 'Criando o servidor' : 'Criar servidor'} icon={faPlus} isSubmit isBusy={isBusy} isDisabled={!isComplete} />
        </>
      }
    >
      <ListGroup>
        <SelectRow label="Guardar em" hint="Onde o mundo, os mods e os backups ficam na nuvem" value={storage} options={STORAGE_OPTIONS} isDisabled={isBusy} onChange={chooseStorage} />
        <TextFieldRow label="Nome" hint="Nome que todos veem na lista" value={groupName} isReadOnly={existingRepo !== undefined} onChange={setTypedName} />
      </ListGroup>
      <ListGroup title="Radmin">
        <TextFieldRow label="Rede" hint="Nome da rede no Radmin" value={radminNetwork} onChange={setTypedNetwork} />
        <TextFieldRow label="Senha" hint="Senha da rede no Radmin" value={radminPassword} onChange={setRadminPassword} />
      </ListGroup>
      <SectionToggle title="Avançado" isOpen={isAdvancedOpen} onToggle={() => setIsAdvancedOpen(!isAdvancedOpen)} />
      {isAdvancedOpen && (
        <>
          <ListGroup>
            <SelectRow
              label="Versão"
              hint="Versão do Minecraft do servidor"
              value={minecraftVersion ?? ''}
              options={(versions.value ?? []).map((version) => ({ value: version, label: version }))}
              onChange={setChosenVersion}
            />
            <SelectRow
              label="Mundo na nuvem"
              hint="Começa um mundo novo ou usa um que já está na nuvem"
              value={existingRepoValue}
              options={[
                { value: NEW_REPO_VALUE, label: 'Novo mundo' },
                ...(repos.value ?? []).map((repo) => ({ value: repoValue(repo), label: repoValue(repo) }))
              ]}
              onChange={setExistingRepoValue}
            />
            <ActionRow
              label="Importar mundo"
              hint="Usa um mundo deste PC"
              detail={worldFolder ? lastPathSegment(worldFolder) : 'Nenhum'}
              icon={faFileImport}
              isDisabled={isBusy}
              onClick={() => void pickWorld()}
            />
          </ListGroup>
        </>
      )}
    </Screen>
  )
}
