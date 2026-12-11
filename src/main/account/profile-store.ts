import { rename } from 'node:fs/promises'
import type { Group, LocalProfile, LocalSettings } from '../../shared/contract'
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from '../../shared/initial-states'
import { SerialQueue } from '../storage/serial-queue'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { migrateLegacyGroup } from './legacy-profile'
import { decryptSecret, encryptSecret } from './token-store'

const UNREADABLE_BACKUP_SUFFIX = '.bak'

type StoredGroup = Omit<Group, 'radminPassword'> & { encryptedRadminPassword: string }

interface StoredProfile extends Omit<LocalProfile, 'groups' | 'settings'> {
  settings?: Partial<LocalSettings>
  groups?: StoredGroup[]
  group?: StoredGroup
  hasFirewallRules?: boolean
}

export interface ProfileStoreDeps {
  path: string
  onChange(profile: LocalProfile): void
}

function toStoredGroup({ radminPassword, ...publicFields }: Group): StoredGroup {
  return { ...publicFields, encryptedRadminPassword: encryptSecret(radminPassword).toString('base64') }
}

function fromStoredGroup({ encryptedRadminPassword, ...publicFields }: StoredGroup): Group {
  return { ...publicFields, radminPassword: decryptSecret(Buffer.from(encryptedRadminPassword, 'base64')) }
}

function toStored({ groups, ...rest }: LocalProfile, hasFirewallRules: boolean): StoredProfile {
  return { ...rest, hasFirewallRules, groups: groups.map(toStoredGroup) }
}

function fromStored(stored: StoredProfile): LocalProfile {
  const { groups: _groups, group: _group, hasFirewallRules: _hasFirewallRules, activeGroup: _activeGroup, settings, ...rest } = stored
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
  private cached?: { profile: LocalProfile; hasFirewallRules: boolean }

  constructor(private readonly deps: ProfileStoreDeps) {}

  async load(): Promise<LocalProfile> {
    return (await this.queue.run(() => this.read())).profile
  }

  update(change: (profile: LocalProfile) => LocalProfile): Promise<LocalProfile> {
    return this.queue.run(async () => {
      const current = await this.read()
      const profile = change(current.profile)
      await this.write(profile, current.hasFirewallRules)
      this.deps.onChange(profile)
      return profile
    })
  }

  async hasFirewallRules(): Promise<boolean> {
    return (await this.queue.run(() => this.read())).hasFirewallRules
  }

  markFirewallRules(): Promise<void> {
    return this.queue.run(async () => this.write((await this.read()).profile, true))
  }

  private async read(): Promise<{ profile: LocalProfile; hasFirewallRules: boolean }> {
    this.cached ??= await this.readFromDisk()
    return this.cached
  }

  private async write(profile: LocalProfile, hasFirewallRules: boolean): Promise<void> {
    await writeJsonAtomic(this.deps.path, toStored(profile, hasFirewallRules))
    this.cached = { profile, hasFirewallRules }
  }

  private async readFromDisk(): Promise<{ profile: LocalProfile; hasFirewallRules: boolean }> {
    try {
      const stored = await readJsonIfExists<StoredProfile>(this.deps.path)
      if (!stored) return { profile: EMPTY_PROFILE, hasFirewallRules: false }
      return { profile: fromStored(stored), hasFirewallRules: stored.hasFirewallRules === true }
    } catch (error) {
      // An unreadable profile must never leave the app blank: keep it aside and start over.
      console.warn('Perfil ilegível, guardado como .bak', error)
      await rename(this.deps.path, this.deps.path + UNREADABLE_BACKUP_SUFFIX)
      return { profile: EMPTY_PROFILE, hasFirewallRules: false }
    }
  }
}
