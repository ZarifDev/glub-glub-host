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
  hasMigratedBackupLimit?: boolean
  settings?: Partial<LocalSettings>
  groups?: StoredGroup[]
  group?: StoredGroup
  hasHostingFirewallRules?: boolean
  /** Written by older versions. */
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

function toStored({ groups, ...rest }: LocalProfile, hasHostingFirewallRules: boolean): StoredProfile {
  return { ...rest, hasMigratedBackupLimit: true, hasHostingFirewallRules, groups: groups.map(toStoredGroup) }
}

function fromStored(stored: StoredProfile): LocalProfile {
  const { groups: _groups, group: _group, hasHostingFirewallRules: _hasHostingFirewallRules, hasFirewallRules: _outdatedMark, activeGroup: _activeGroup, settings, hasMigratedBackupLimit, ...rest } = stored
  const migrated = migrateLegacyGroup(stored)
  const backupLimit = hasMigratedBackupLimit ? settings?.backupLimit : undefined
  return {
    ...rest,
    groups: migrated.groups.map(fromStoredGroup),
    activeGroup: migrated.activeGroup,
    settings: { ...DEFAULT_SETTINGS, ...settings, backupLimit: backupLimit ?? DEFAULT_SETTINGS.backupLimit }
  }
}

export class ProfileStore {
  private readonly queue = new SerialQueue()
  private cached?: { profile: LocalProfile; hasHostingFirewallRules: boolean }

  constructor(private readonly deps: ProfileStoreDeps) {}

  async load(): Promise<LocalProfile> {
    return (await this.queue.run(() => this.read())).profile
  }

  update(change: (profile: LocalProfile) => LocalProfile): Promise<LocalProfile> {
    return this.queue.run(async () => {
      const current = await this.read()
      const profile = change(current.profile)
      await this.write(profile, current.hasHostingFirewallRules)
      this.deps.onChange(profile)
      return profile
    })
  }

  async hasHostingFirewallRules(): Promise<boolean> {
    return (await this.queue.run(() => this.read())).hasHostingFirewallRules
  }

  markHostingFirewallRules(): Promise<void> {
    return this.queue.run(async () => this.write((await this.read()).profile, true))
  }

  private async read(): Promise<{ profile: LocalProfile; hasHostingFirewallRules: boolean }> {
    this.cached ??= await this.readFromDisk()
    return this.cached
  }

  private async write(profile: LocalProfile, hasHostingFirewallRules: boolean): Promise<void> {
    await writeJsonAtomic(this.deps.path, toStored(profile, hasHostingFirewallRules))
    this.cached = { profile, hasHostingFirewallRules }
  }

  private async readFromDisk(): Promise<{ profile: LocalProfile; hasHostingFirewallRules: boolean }> {
    try {
      const stored = await readJsonIfExists<StoredProfile>(this.deps.path)
      if (!stored) return { profile: EMPTY_PROFILE, hasHostingFirewallRules: false }
      return { profile: fromStored(stored), hasHostingFirewallRules: stored.hasHostingFirewallRules === true }
    } catch (error) {
      // An unreadable profile must never leave the app blank: keep it aside and start over.
      console.warn('Perfil ilegível, guardado como .bak', error)
      await rename(this.deps.path, this.deps.path + UNREADABLE_BACKUP_SUFFIX)
      return { profile: EMPTY_PROFILE, hasHostingFirewallRules: false }
    }
  }
}
