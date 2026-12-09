import { rename } from 'node:fs/promises'
import type { Group, GroupNetwork, LocalProfile, LocalSettings } from '../../shared/contract'
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from '../../shared/initial-states'
import { SerialQueue } from '../storage/serial-queue'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { migrateLegacyGroup } from './legacy-profile'
import { decryptSecret, encryptSecret } from './token-store'

const UNREADABLE_BACKUP_SUFFIX = '.bak'

type StoredNetwork = Omit<GroupNetwork, 'secret'> & { encryptedSecret: string }

type StoredGroup = Omit<Group, 'radminPassword' | 'network'> & { encryptedRadminPassword: string; network?: StoredNetwork }

interface StoredProfile extends Omit<LocalProfile, 'groups' | 'settings'> {
  settings?: Partial<LocalSettings>
  groups?: StoredGroup[]
  group?: StoredGroup
  /** Replaced by firewallRulesVersion; dropped on the next write. */
  hasFirewallRules?: boolean
  firewallRulesVersion?: number
}

interface ProfileState {
  profile: LocalProfile
  firewallRulesVersion?: number
}

export interface ProfileStoreDeps {
  path: string
  onChange(profile: LocalProfile): void
}

const encrypt = (text: string): string => encryptSecret(text).toString('base64')
const decrypt = (stored: string): string => decryptSecret(Buffer.from(stored, 'base64'))

function toStoredGroup({ radminPassword, network, ...publicFields }: Group): StoredGroup {
  const storedNetwork = network && { name: network.name, peers: network.peers, encryptedSecret: encrypt(network.secret) }
  return { ...publicFields, encryptedRadminPassword: encrypt(radminPassword), network: storedNetwork }
}

function fromStoredGroup({ encryptedRadminPassword, network, ...publicFields }: StoredGroup): Group {
  const readNetwork = network && { name: network.name, peers: network.peers, secret: decrypt(network.encryptedSecret) }
  return { ...publicFields, radminPassword: decrypt(encryptedRadminPassword), network: readNetwork }
}

function toStored({ groups, ...rest }: LocalProfile, firewallRulesVersion: number | undefined): StoredProfile {
  return { ...rest, firewallRulesVersion, groups: groups.map(toStoredGroup) }
}

function fromStored(stored: StoredProfile): LocalProfile {
  const {
    groups: _groups,
    group: _group,
    hasFirewallRules: _hasFirewallRules,
    firewallRulesVersion: _firewallRulesVersion,
    activeGroup: _activeGroup,
    settings,
    ...rest
  } = stored
  const migrated = migrateLegacyGroup(stored)
  return {
    ...rest,
    groups: migrated.groups.map(fromStoredGroup),
    activeGroup: migrated.activeGroup,
    settings: { ...DEFAULT_SETTINGS, ...settings }
  }
}

export class ProfileStore {
  private readonly queue = new SerialQueue()
  private cached?: ProfileState

  constructor(private readonly deps: ProfileStoreDeps) {}

  async load(): Promise<LocalProfile> {
    return (await this.queue.run(() => this.read())).profile
  }

  update(change: (profile: LocalProfile) => LocalProfile): Promise<LocalProfile> {
    return this.queue.run(async () => {
      const current = await this.read()
      const profile = change(current.profile)
      await this.write(profile, current.firewallRulesVersion)
      this.deps.onChange(profile)
      return profile
    })
  }

  async firewallRulesVersion(): Promise<number | undefined> {
    return (await this.queue.run(() => this.read())).firewallRulesVersion
  }

  markFirewallRules(version: number): Promise<void> {
    return this.queue.run(async () => this.write((await this.read()).profile, version))
  }

  private async read(): Promise<ProfileState> {
    this.cached ??= await this.readFromDisk()
    return this.cached
  }

  private async write(profile: LocalProfile, firewallRulesVersion: number | undefined): Promise<void> {
    await writeJsonAtomic(this.deps.path, toStored(profile, firewallRulesVersion))
    this.cached = { profile, firewallRulesVersion }
  }

  private async readFromDisk(): Promise<ProfileState> {
    try {
      const stored = await readJsonIfExists<StoredProfile>(this.deps.path)
      if (!stored) return { profile: EMPTY_PROFILE }
      return { profile: fromStored(stored), firewallRulesVersion: stored.firewallRulesVersion }
    } catch (error) {
      // An unreadable profile must never leave the app blank: keep it aside and start over.
      console.warn('Perfil ilegível, guardado como .bak', error)
      await rename(this.deps.path, this.deps.path + UNREADABLE_BACKUP_SUFFIX)
      return { profile: EMPTY_PROFILE }
    }
  }
}
