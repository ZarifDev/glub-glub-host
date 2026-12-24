import type { WorldRepo } from '../../../shared/contract'
import { repoKey } from '../../../shared/world-repo'

export const INSTALLED_PACKS_KEY = 'installed-packs'
export const LAUNCHERS_KEY = 'launchers'
export const MINECRAFT_VERSIONS_KEY = 'minecraft-versions'
export const RECEIVED_INVITES_KEY = 'received-invites'
export const backupsKey = (group: WorldRepo): string => `backups:${repoKey(group)}`
export const inviteCodeKey = (group: WorldRepo): string => `invite-code:${repoKey(group)}`
export const invitedKey = (group: WorldRepo): string => `invited:${repoKey(group)}`
export const membersKey = (group: WorldRepo): string => `members:${repoKey(group)}`
export const pcModsKey = (group: WorldRepo): string => `pc-mods:${repoKey(group)}`
