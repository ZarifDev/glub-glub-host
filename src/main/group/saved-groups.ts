import type { GroupServiceDeps } from './group-service'
import type { Group, LocalProfile, ModLoader, ModsSource, StorageKind, WorldRepo } from '../../shared/contract'
import { accountOfKind, storageKindOf } from '../../shared/storage-account'
import { findActiveGroup, canManage, isOwnedBy, isSameRepo } from '../../shared/world-repo'
import { readModsSignature } from '../mods/mods-signature'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { requireGroupSettings } from './group-settings'


const LOGIN_REQUIRED_MESSAGES: Record<StorageKind, string> = { github: 'Entre com o GitHub primeiro', 'google-drive': 'Entre com o Google primeiro' }
export const NO_GROUP_MESSAGE = 'Sem servidor'
export const UNKNOWN_GROUP_MESSAGE = 'Servidor não encontrado'
export const GROUP_CHANGED_MESSAGE = 'O servidor mudou. Confira a seleção.'
const MANAGERS_ONLY_MESSAGE = 'Só o dono ou um operador'

export interface SignedIn {
  credentials: StorageCredentials
  /** The account is the one that reaches the group. */
  profile: LocalProfile & Required<Pick<LocalProfile, 'account'>>
  group?: Group
}

/** The groups saved on this PC, each with the account that reaches it. */
export class SavedGroups {
  constructor(private readonly deps: Pick<GroupServiceDeps, 'profiles' | 'loadCredentials'>) {}

  /** With the account of the group in use, unless another kind is asked for. */
  async requireSignedIn(requestedKind?: StorageKind): Promise<SignedIn> {
    const profile = await this.deps.profiles.load()
    const group = findActiveGroup(profile)
    const kind = requestedKind ?? (group ? storageKindOf(group) : 'github')
    const credentials = await this.deps.loadCredentials(kind)
    const account = accountOfKind(profile, kind)
    if (!credentials || !account) throw new Error(LOGIN_REQUIRED_MESSAGES[kind])
    return { credentials, profile: { ...profile, account }, group }
  }

  async requireActiveGroup(expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireSignedIn()
    if (!signedIn.group) throw new Error(NO_GROUP_MESSAGE)
    if (expected && !isSameRepo(signedIn.group, expected)) throw new Error(GROUP_CHANGED_MESSAGE)
    return { ...signedIn, group: signedIn.group }
  }

  /** A saved group by repo, or the active one when no repo is given. */
  async requireGroup(repo?: WorldRepo): Promise<SignedIn & { group: Group; isActive: boolean }> {
    const { groups, activeGroup } = await this.deps.profiles.load()
    const group = findActiveGroup({ groups, activeGroup: repo ?? activeGroup })
    if (!group) throw new Error(repo ? UNKNOWN_GROUP_MESSAGE : NO_GROUP_MESSAGE)
    const signedIn = await this.requireSignedIn(storageKindOf(group))
    return { ...signedIn, group, isActive: signedIn.group !== undefined && isSameRepo(signedIn.group, group) }
  }

  async requireOwnedGroup(notOwnerMessage: string, expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    const signedIn = await this.requireActiveGroup(expected)
    if (!isOwnedBy(signedIn.group, signedIn.profile.account.login)) throw new Error(notOwnerMessage)
    return signedIn
  }

  async requireManagedGroup(expected?: WorldRepo): Promise<SignedIn & { group: Group }> {
    return this.assertManager(await this.requireActiveGroup(expected))
  }

  /** Also when it is no longer the one in use. */
  async requireManagedRepo(repo?: WorldRepo): Promise<SignedIn & { group: Group }> {
    return this.assertManager(await this.requireGroup(repo))
  }

  /** Operators are read from the storage each time, so a role taken back stops working at once. */
  private async assertManager(signedIn: SignedIn & { group: Group }): Promise<SignedIn & { group: Group }> {
    const { credentials, profile, group } = signedIn
    if (isOwnedBy(group, profile.account.login)) return signedIn
    const { operators } = await requireGroupSettings(openGroupStorage(group, credentials))
    if (!canManage({ ...group, operators }, profile.account.login)) throw new Error(MANAGERS_ONLY_MESSAGE)
    return signedIn
  }

  async update(repo: WorldRepo, change: Partial<Group>): Promise<void> {
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => isSameRepo(known, repo) ? { ...known, ...change } : known)
    }))
  }

  async save(group: Group): Promise<void> {
    await this.deps.profiles.update((profile) => {
      const isKnown = profile.groups.some((known) => isSameRepo(known, group))
      const merge = (known: Group): Group => (isSameRepo(known, group) ? { ...known, ...group, awaitsAccess: undefined } : known)
      const groups = isKnown ? profile.groups.map(merge) : [...profile.groups, group]
      return { ...profile, groups, activeGroup: { owner: group.owner, name: group.name } }
    })
  }
  /** With the folder known, the app can tell when the pack has an update. */
  async rememberPackFolder(group: Group, folder: string, loader: ModLoader): Promise<void> {
    const modsSource: ModsSource = { kind: 'folder', folder, loader, signature: await readModsSignature(folder) }
    await this.deps.profiles.update((profile) => ({
      ...profile,
      groups: profile.groups.map((known) => (isSameRepo(known, group) ? { ...known, modsSource } : known))
    }))
  }
}
