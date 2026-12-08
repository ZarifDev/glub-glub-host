import { faCheck, faChevronLeft, faFolderOpen, faSpinner } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import type { WorldRepo, WorldRepoChoice } from '../../../shared/contract'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { ErrorText } from '../components/ErrorText'
import { FieldRow } from '../components/FieldRow'
import { Group } from '../components/Group'
import { SegmentedControl } from '../components/SegmentedControl'
import { useAsyncAction } from '../hooks/use-async-action'
import { describeError, mineServer } from '../mine-server'

const DEFAULT_MEMORY_GB = '4'
const MEGABYTES_PER_GIGABYTE = 1024

type RepoMode = WorldRepoChoice['mode']

const REPO_MODES: { value: RepoMode; label: string }[] = [
  { value: 'new', label: 'Novo' },
  { value: 'existing', label: 'Existente' }
]

interface CreateGroupScreenProps {
  onBack: () => void
  onCreated: (inviteCode: string) => void
}

const repoKey = (repo: WorldRepo): string => `${repo.owner}/${repo.name}`

export function CreateGroupScreen({ onBack, onCreated }: CreateGroupScreenProps) {
  const [repoMode, setRepoMode] = useState<RepoMode>('new')
  const [newRepoName, setNewRepoName] = useState('')
  const [worldRepos, setWorldRepos] = useState<WorldRepo[]>()
  const [existingRepo, setExistingRepo] = useState<WorldRepo>()
  const [reposError, setReposError] = useState<string>()
  const [radminNetwork, setRadminNetwork] = useState('')
  const [radminPassword, setRadminPassword] = useState('')
  const [minecraftVersion, setMinecraftVersion] = useState('')
  const [memoryGb, setMemoryGb] = useState(DEFAULT_MEMORY_GB)
  const [worldFolder, setWorldFolder] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()

  useEffect(() => {
    mineServer.getLatestMinecraftVersion().then(
      (latest) => setMinecraftVersion((current) => current || latest),
      (error) => console.error(describeError(error))
    )
  }, [])

  useEffect(() => {
    if (repoMode !== 'existing' || worldRepos) return
    mineServer.listWorldRepos().then(setWorldRepos, (error) => setReposError(describeError(error)))
  }, [repoMode, worldRepos])

  const memoryMb = Number(memoryGb) * MEGABYTES_PER_GIGABYTE
  const hasRepo = repoMode === 'new' ? newRepoName.trim() !== '' : existingRepo !== undefined
  const isComplete =
    hasRepo && [radminNetwork, radminPassword, minecraftVersion].every((field) => field.trim() !== '') && memoryMb > 0

  const pickWorld = () => run(async () => setWorldFolder(await mineServer.pickWorldFolder()))
  const create = () =>
    run(async () => {
      const repo: WorldRepoChoice =
        repoMode === 'new' ? { mode: 'new', name: newRepoName.trim() } : { mode: 'existing', repo: existingRepo! }
      const inviteCode = await mineServer.createGroup({
        repo,
        radminNetwork: radminNetwork.trim(),
        radminPassword,
        settings: { minecraftVersion: minecraftVersion.trim(), memoryMb },
        importWorldFrom: worldFolder
      })
      onCreated(inviteCode)
    })

  return (
    <main className="screen">
      <h1 className="title">Criar grupo</h1>
      <SegmentedControl options={REPO_MODES} selected={repoMode} onChange={setRepoMode} />
      {repoMode === 'new' ? (
        <Group title="Repositório privado">
          <FieldRow label="Nome" value={newRepoName} placeholder="mundo-do-grupo" onChange={setNewRepoName} />
        </Group>
      ) : (
        <Group title="Repositórios privados">
          {renderWorldRepos()}
        </Group>
      )}
      <Group title="Rede Radmin">
        <FieldRow label="Nome" value={radminNetwork} placeholder="Nome da rede" onChange={setRadminNetwork} />
        <FieldRow label="Senha" type="password" value={radminPassword} placeholder="Senha da rede" onChange={setRadminPassword} />
      </Group>
      <Group title="Servidor">
        <FieldRow label="Versão" value={minecraftVersion} placeholder="1.21.4" onChange={setMinecraftVersion} />
        <FieldRow label="Memória (GB)" type="number" value={memoryGb} onChange={setMemoryGb} />
        <ActionRow
          label="Mundo"
          value={worldFolder ?? 'Opcional'}
          icon={faFolderOpen}
          isDisabled={isBusy}
          onClick={pickWorld}
        />
      </Group>
      <Button label={isBusy ? 'Criando' : 'Criar grupo'} isDisabled={!isComplete || isBusy} onClick={create} />
      <ErrorText message={errorMessage} />
      <Group>
        <ActionRow label="Voltar" icon={faChevronLeft} onClick={onBack} />
      </Group>
    </main>
  )

  function renderWorldRepos() {
    if (reposError) return <ActionRow label={reposError} />
    if (!worldRepos) return <ActionRow label="Carregando" icon={faSpinner} iconTone="tone-accent" isSpinning />
    if (worldRepos.length === 0) return <ActionRow label="Nenhum repositório privado" />
    return worldRepos.map((repo) => (
      <ActionRow
        key={repoKey(repo)}
        label={repoKey(repo)}
        trailingIcon={existingRepo && repoKey(existingRepo) === repoKey(repo) ? faCheck : undefined}
        onClick={() => setExistingRepo(repo)}
      />
    ))
  }
}
