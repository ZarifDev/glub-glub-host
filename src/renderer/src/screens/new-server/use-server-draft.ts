import { useEffect, useMemo, useState } from 'react'
import type { Group, GroupInfo, InstalledPack, LocalProfile, PackTarget, StorageKind } from '../../../../shared/contract'
import { generateNetworkSuffix, generateRadminPassword } from '../../../../shared/generate-radmin-access'
import { DEFAULT_SERVER_OPTIONS } from '../../../../shared/initial-states'
import { DEFAULT_NEW_WORLD, resolveNewWorld, type NewWorld } from '../../../../shared/new-world'
import { isPackArchive, withoutModSuffix } from '../../../../shared/pack-file'
import { resolveDedicatedProperties } from '../../../../shared/server-properties'
import { isHostStatusPending } from '../../../../shared/session-phases'
import { accountOfKind } from '../../../../shared/storage-account'
import { hostApi } from '../../app/glub-glub-host'
import { lastPathSegment } from '../../format/last-path-segment'
import { MINECRAFT_VERSIONS_KEY } from '../../hooks/cache-keys'
import { useAsyncAction } from '../../hooks/use-async-action'
import type { GroupInfoState } from '../../hooks/use-group-info'
import type { Invitee } from '../../hooks/use-known-players'
import { useLoadedValue } from '../../hooks/use-loaded-value'
import { useSessionStatus } from '../../hooks/use-session-status'

/** Typing, being created, shown as created and, last, looking like the server it became. */
export type DraftStage = 'editing' | 'creating' | 'created' | 'settled'

const SUGGESTED_NAME = 'Novo servidor'
const CREATED_MARK_MS = 1_200
const SETTLE_MS = 900
/** The screen that comes next should not open looking for a host. */
const MAX_STATUS_WAIT_MS = 4_000
const NO_GROUP = { owner: '', name: '' }

interface DraftMod extends PackTarget {
  path: string
  name: string
  /** A whole modpack, of which a server has one. */
  isPack: boolean
}

/** A new modpack takes the place of the one before, and comes first: the single mods land on top of it. */
export function withMods(chosen: DraftMod[], added: DraftMod[]): DraftMod[] {
  const all = [...chosen, ...added]
  const pack = all.filter(({ isPack }) => isPack).at(-1)
  const singles = new Map(all.filter(({ isPack }) => !isPack).map((mod) => [mod.path, mod]))
  return [...(pack ? [pack] : []), ...singles.values()]
}

interface Draft {
  stage: DraftStage
  name: string
  isNamed: boolean
  storage?: StorageKind
  choices: Partial<GroupInfo>
  worldFolder?: string
  newWorld: NewWorld
  invitees: Invitee[]
  mods: DraftMod[]
}

const EMPTY_DRAFT: Draft = { stage: 'editing', name: SUGGESTED_NAME, isNamed: false, choices: {}, newWorld: DEFAULT_NEW_WORLD, invitees: [], mods: [] }

const INITIAL_INFO = {
  isOnlineMode: true,
  serverOptions: DEFAULT_SERVER_OPTIONS,
  dedicatedProperties: resolveDedicatedProperties(undefined, () => undefined)
}

interface ServerDraftOptions {
  isOpen: boolean
  profile: LocalProfile
  /** The group in use, which is the new one once it is created. */
  activeGroup?: Group
  onFinished: (uninvitedLogins: string[]) => void
}

/** A server that does not exist yet: everything chosen stays here until it is saved, all at once. */
export function useServerDraft({ isOpen, profile, activeGroup, onFinished }: ServerDraftOptions) {
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [uninvitedLogins, setUninvitedLogins] = useState<string[]>([])
  const change = (changed: Partial<Draft>) => setDraft((current) => ({ ...current, ...changed }))
  const creation = useAsyncAction()
  const picking = useAsyncAction()
  const readingMods = useAsyncAction()
  const { value: versions, errorMessage: versionsError } = useLoadedValue(hostApi.listMinecraftVersions, { isEnabled: isOpen, cacheKey: MINECRAFT_VERSIONS_KEY })

  const { stage, choices, invitees, worldFolder, newWorld, mods } = draft
  const storage = draft.storage ?? (profile.account ? 'github' : 'google-drive')
  const owner = accountOfKind(profile, storage)?.login ?? ''
  const name = draft.name.trim()
  const newestVersion = versions?.[0]
  const pack = mods.find(({ isPack }) => isPack)
  const info = useMemo<GroupInfo | undefined>(
    // What the modpack was made for wins over what was chosen, which comes back once it is taken out.
    () => (newestVersion ? { ...INITIAL_INFO, minecraftVersion: newestVersion, owner, ...choices, ...(pack?.minecraftVersion && { minecraftVersion: pack.minecraftVersion }), loader: pack?.loader } : undefined),
    [newestVersion, owner, choices, pack]
  )
  const isVersionOfPack = pack?.minecraftVersion !== undefined
  const groupInfo: GroupInfoState = {
    repo: { owner, name },
    info,
    errorMessage: versionsError,
    refresh: () => undefined,
    update: (update) => info && change({ choices: update(info) }),
    save: async (saved) => setDraft((current) => ({ ...current, choices: { ...current.choices, ...saved } }))
  }

  const addMods = async (found: Omit<DraftMod, keyof PackTarget>[]) => {
    const read = await Promise.all(found.map(async (mod) => (mod.isPack ? { ...mod, ...(await hostApi.readPackTarget(mod.path)) } : mod)))
    setDraft((current) => ({ ...current, mods: withMods(current.mods, read) }))
  }

  const canCreate = name !== '' && info !== undefined && !readingMods.isBusy
  const create = () => {
    if (!info || !canCreate || stage !== 'editing') return
    change({ stage: 'creating' })
    void creation.run(async () => {
      setUninvitedLogins(await hostApi.createGroup({
        storage,
        name,
        minecraftVersion: info.minecraftVersion,
        isOnlineMode: info.isOnlineMode,
        // An imported world already says all of it.
        serverOptions: { ...info.serverOptions, newWorld: worldFolder ? undefined : resolveNewWorld(newWorld) },
        radminNetwork: `${name}-${generateNetworkSuffix()}`,
        radminPassword: generateRadminPassword(),
        importWorldFrom: worldFolder,
        invitedLogins: invitees.map(({ login }) => login),
        mods: mods.map(({ path, name: title }) => ({ path, name: title })),
        isVersionOfPack
      }))
    }).then((isCreated) => change({ stage: isCreated ? 'created' : 'editing' }))
  }

  const isStatusKnown = !isHostStatusPending(useSessionStatus(isOpen && activeGroup ? activeGroup : NO_GROUP))
  useEffect(() => {
    if (stage !== 'created' && stage !== 'settled') return
    // Left meanwhile, there is nobody to show the end of it to.
    if (!isOpen) return setDraft(EMPTY_DRAFT)
    if (stage === 'created') {
      const timer = setTimeout(() => change({ stage: 'settled' }), CREATED_MARK_MS)
      return () => clearTimeout(timer)
    }
    const timer = setTimeout(() => {
      onFinished(uninvitedLogins)
      setDraft(EMPTY_DRAFT)
    }, isStatusKnown ? SETTLE_MS : MAX_STATUS_WAIT_MS)
    return () => clearTimeout(timer)
    // The rest is read when the time comes.
  }, [stage, isOpen, isStatusKnown])

  return {
    stage,
    name: draft.name,
    isNamed: draft.isNamed,
    rename: (typed: string) => change({ name: typed, isNamed: true }),
    storage,
    // Each place knows people by another login.
    chooseStorage: (chosen: StorageKind) => change({ storage: chosen, invitees: chosen === storage ? invitees : [] }),
    owner,
    groupInfo,
    versions,
    worldFolder,
    pickWorld: () =>
      void picking.run(async () => {
        const picked = await hostApi.pickWorldFolder()
        if (picked) change({ worldFolder: picked })
      }),
    newWorld,
    changeNewWorld: (changed: Partial<NewWorld>) => change({ newWorld: { ...newWorld, ...changed } }),
    dropWorld: () => change({ worldFolder: undefined }),
    invitees,
    addInvitee: (invitee: Invitee) => change({ invitees: [...invitees, invitee] }),
    dropInvitee: (login: string) => change({ invitees: invitees.filter((invitee) => invitee.login !== login) }),
    mods,
    isVersionOfPack,
    addPack: ({ folder, name: title }: InstalledPack) => void readingMods.run(() => addMods([{ path: folder, name: title, isPack: true }])),
    pickMods: () =>
      void readingMods.run(async () => {
        const paths = await hostApi.pickModFiles()
        await addMods(paths.map((path) => ({ path, name: withoutModSuffix(lastPathSegment(path)), isPack: isPackArchive(path) })))
      }),
    dropMod: (path: string) => change({ mods: mods.filter((mod) => mod.path !== path) }),
    isReadingMods: readingMods.isBusy,
    modsError: readingMods.errorMessage,
    canCreate,
    create,
    discard: () => {
      creation.clearError()
      picking.clearError()
      readingMods.clearError()
      setDraft(EMPTY_DRAFT)
    },
    errorMessage: creation.errorMessage ?? versionsError,
    worldError: picking.errorMessage
  }
}

export type ServerDraft = ReturnType<typeof useServerDraft>
