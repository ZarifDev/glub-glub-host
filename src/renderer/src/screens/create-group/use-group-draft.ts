import { useCallback, useState } from 'react'
import type { StorageKind, WorldRepo } from '../../../../shared/contract'
import { hostApi } from '../../app/glub-glub-host'
import { useAsyncAction } from '../../hooks/use-async-action'
import { MINECRAFT_VERSIONS_KEY } from '../../hooks/cache-keys'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { generateNetworkSuffix, generateRadminPassword } from '../../../../shared/generate-radmin-access'

export const NEW_REPO_VALUE = ''

export const repoValue = (repo: WorldRepo): string => `${repo.owner}/${repo.name}`

interface GroupDraftOptions {
  initialStorage: StorageKind
  hasAccountFor: (kind: StorageKind) => boolean
  onCreated: (inviteCode: string) => void
}

/** What the new server will be: what was typed, what is filled in for it and the request that creates it. */
export function useGroupDraft({ initialStorage, hasAccountFor, onCreated }: GroupDraftOptions) {
  const [storage, setStorage] = useState(initialStorage)
  const [typedName, setTypedName] = useState('')
  const [typedNetwork, setTypedNetwork] = useState<string>()
  const [networkSuffix] = useState(generateNetworkSuffix)
  const [radminPassword, setRadminPassword] = useState(generateRadminPassword)
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)
  const [chosenVersion, setChosenVersion] = useState<string>()
  const [existingRepoValue, setExistingRepoValue] = useState(NEW_REPO_VALUE)
  const [worldFolder, setWorldFolder] = useState<string>()
  const { isBusy, errorMessage, run } = useAsyncAction()
  const versions = useLoadedValue(hostApi.listMinecraftVersions, { cacheKey: MINECRAFT_VERSIONS_KEY })
  const loadRepos = useCallback(() => hostApi.listWorldRepos(storage), [storage])
  const repos = useLoadedValue(loadRepos, { isEnabled: isAdvancedOpen })

  const existingRepo = repos.value?.find((repo) => repoValue(repo) === existingRepoValue)
  const groupName = existingRepo?.name ?? typedName
  const radminNetwork = typedNetwork ?? (groupName.trim() === '' ? '' : `${groupName.trim()}-${networkSuffix}`)
  const minecraftVersion = chosenVersion ?? versions.value?.[0]
  const isComplete = groupName.trim() !== '' && radminNetwork.trim() !== '' && radminPassword !== '' && minecraftVersion !== undefined

  const chooseStorage = (value: string) => {
    const kind = value as StorageKind
    if (!hasAccountFor(kind)) return
    setStorage(kind)
    setExistingRepoValue(NEW_REPO_VALUE)
  }
  const pickWorld = () =>
    run(async () => {
      const picked = await hostApi.pickWorldFolder()
      if (picked) setWorldFolder(picked)
    })
  const create = () =>
    run(async () => {
      const inviteCode = await hostApi.createGroup({
        storage,
        repo: existingRepo ? { mode: 'existing', repo: existingRepo } : { mode: 'new', name: groupName.trim() },
        minecraftVersion: minecraftVersion!,
        radminNetwork: radminNetwork.trim(),
        radminPassword,
        importWorldFrom: worldFolder
      })
      onCreated(inviteCode)
    })

  return {
    storage, chooseStorage, groupName, setTypedName, existingRepo, existingRepoValue, setExistingRepoValue,
    radminNetwork, setTypedNetwork, radminPassword, setRadminPassword, isAdvancedOpen, setIsAdvancedOpen,
    versions, minecraftVersion, setChosenVersion, repos, worldFolder, pickWorld,
    isComplete, isBusy, errorMessage, create
  }
}
