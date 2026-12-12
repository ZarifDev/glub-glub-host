import { faChevronDown, faChevronUp, faFolderOpen, faSliders } from '@fortawesome/free-solid-svg-icons'
import { useState } from 'react'
import type { WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { Button } from '../../components/button/Button'
import { ErrorMessage } from '../../components/error-message/ErrorMessage'
import { ListGroup } from '../../components/list-group/ListGroup'
import { ActionRow } from '../../components/action-row/ActionRow'
import { Screen } from '../../components/screen/Screen'
import { SelectRow } from '../../components/select-row/SelectRow'
import { TextFieldRow } from '../../components/text-field-row/TextFieldRow'
import { TransferSlot } from '../../components/transfer-bar/TransferSlot'
import { useAsyncAction } from '../../hooks/use-async-action'
import { lastPathSegment } from '../../format/last-path-segment'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import './create-group-screen.css'
import { RadminLink } from '../../components/radmin-link/RadminLink'
import { generateNetworkSuffix, generateRadminPassword } from './generate-radmin-password'

const NEW_REPO_VALUE = ''

interface CreateGroupScreenProps {
  onBack: () => void
  onCreated: (inviteCode: string) => void
}

const repoValue = (repo: WorldRepo): string => `${repo.owner}/${repo.name}`

export function CreateGroupScreen({ onBack, onCreated }: CreateGroupScreenProps) {
  const [typedName, setTypedName] = useState('')
  const [typedNetwork, setTypedNetwork] = useState<string>()
  const [networkSuffix] = useState(generateNetworkSuffix)
  const [radminPassword, setRadminPassword] = useState(generateRadminPassword)
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)
  const [chosenVersion, setChosenVersion] = useState<string>()
  const [existingRepoValue, setExistingRepoValue] = useState(NEW_REPO_VALUE)
  const [worldFolder, setWorldFolder] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const versions = useLoadedValue(hostApi.listMinecraftVersions)
  const repos = useLoadedValue(hostApi.listWorldRepos, isAdvancedOpen)

  const existingRepo = repos.value?.find((repo) => repoValue(repo) === existingRepoValue)
  const groupName = existingRepo?.name ?? typedName
  const radminNetwork = typedNetwork ?? (groupName.trim() === '' ? '' : `${groupName.trim()}-${networkSuffix}`)
  const minecraftVersion = chosenVersion ?? versions.value?.[0]
  const isComplete = groupName.trim() !== '' && radminNetwork.trim() !== '' && radminPassword !== '' && minecraftVersion !== undefined

  const pickWorld = () =>
    run(async () => {
      const picked = await hostApi.pickWorldFolder()
      if (picked) setWorldFolder(picked)
    })
  const create = () =>
    run(async () => {
      const inviteCode = await hostApi.createGroup({
        repo: existingRepo ? { mode: 'existing', repo: existingRepo } : { mode: 'new', name: groupName.trim() },
        minecraftVersion: minecraftVersion!,
        radminNetwork: radminNetwork.trim(),
        radminPassword,
        importWorldFrom: worldFolder
      })
      onCreated(inviteCode)
    })

  return (
    <Screen
      title="Novo grupo"
      onBack={onBack}
      onSubmit={() => isComplete && !isBusy && create()}
      footer={
        <>
          <TransferSlot isActive={isBusy} />
          <ErrorMessage message={errorMessage ?? versions.errorMessage ?? repos.errorMessage} />
          <Button label={isBusy ? 'Criando o grupo…' : 'Criar grupo'} isSubmit isBusy={isBusy} isDisabled={!isComplete} />
        </>
      }
    >
      <ListGroup hasFields>
        <TextFieldRow label="Nome" value={groupName} isReadOnly={existingRepo !== undefined} onChange={setTypedName} />
      </ListGroup>
      <ListGroup title="Radmin" hasFields>
        <TextFieldRow label="Rede" value={radminNetwork} onChange={setTypedNetwork} />
        <TextFieldRow label="Senha" value={radminPassword} isMonospaced onChange={setRadminPassword} />
      </ListGroup>
      <p className="create-group-hint">
        O app cria a rede no <RadminLink />. Se o nome já existir, troque aqui.
      </p>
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
              label="Mundo no GitHub"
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
