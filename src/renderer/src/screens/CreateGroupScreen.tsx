import { faChevronLeft, faFolderOpen } from '@fortawesome/free-solid-svg-icons'
import { useEffect, useState } from 'react'
import { ActionRow } from '../components/ActionRow'
import { Button } from '../components/Button'
import { ErrorText } from '../components/ErrorText'
import { FieldRow } from '../components/FieldRow'
import { Group } from '../components/Group'
import { useAsyncAction } from '../hooks/use-async-action'
import { describeError, mineServer, openExternalLink } from '../mine-server'

const TOKEN_CREATION_URL = 'https://github.com/settings/personal-access-tokens/new'
const REPOSITORY_PATTERN = /^[^/\s]+\/[^/\s]+$/
const DEFAULT_MEMORY_GB = '4'
const MEGABYTES_PER_GIGABYTE = 1024

interface CreateGroupScreenProps {
  onBack: () => void
  onCreated: (inviteCode: string) => void
}

export function CreateGroupScreen({ onBack, onCreated }: CreateGroupScreenProps) {
  const [repository, setRepository] = useState('')
  const [token, setToken] = useState('')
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

  const memoryMb = Number(memoryGb) * MEGABYTES_PER_GIGABYTE
  const isComplete =
    REPOSITORY_PATTERN.test(repository.trim()) &&
    [token, radminNetwork, radminPassword, minecraftVersion].every((field) => field.trim() !== '') &&
    memoryMb > 0

  const pickWorld = () => run(async () => setWorldFolder(await mineServer.pickWorldFolder()))
  const create = () =>
    run(async () => {
      const [owner, repo] = repository.trim().split('/')
      const inviteCode = await mineServer.createGroup({
        invite: {
          owner,
          repo,
          token: token.trim(),
          radminNetwork: radminNetwork.trim(),
          radminPassword
        },
        settings: { minecraftVersion: minecraftVersion.trim(), memoryMb },
        importWorldFrom: worldFolder
      })
      onCreated(inviteCode)
    })

  return (
    <main className="screen">
      <h1 className="title">Criar grupo</h1>
      <div className="steps">
        <p>1. Crie um repositório privado no GitHub.</p>
        <p>2. Crie um token só para ele, com Contents: leitura e escrita.</p>
        <a href={TOKEN_CREATION_URL} target="_blank" rel="noreferrer">
          Criar token
        </a>
      </div>
      <Group title="GitHub">
        <FieldRow label="Repositório" value={repository} placeholder="dono/nome" onChange={setRepository} />
        <FieldRow label="Token" type="password" value={token} placeholder="github_pat_..." onChange={setToken} />
      </Group>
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
}
