import type { LocalProfile, StorageAccount, StorageKind, StoredRepo } from './contract'

export const INVITE_PREFIX = 'ggh2.'

/** Its own, so a version that only knows GitHub refuses the code instead of looking for the group there. */
export const DRIVE_INVITE_PREFIX = 'ggd1.'

export const STORAGE_KINDS: StorageKind[] = ['github', 'google-drive']

export const storageKindOf = (repo: StoredRepo): StorageKind => (repo.driveFolderId ? 'google-drive' : 'github')

export const accountOfKind = (profile: Pick<LocalProfile, 'account' | 'driveAccount'>, kind: StorageKind): StorageAccount | undefined =>
  kind === 'google-drive' ? profile.driveAccount : profile.account

/** The account that reaches the group; without a group, whichever is signed in. */
export const accountOf = (profile: Pick<LocalProfile, 'account' | 'driveAccount'>, group: StoredRepo | undefined): StorageAccount | undefined =>
  group ? accountOfKind(profile, storageKindOf(group)) : (profile.account ?? profile.driveAccount)

export const isInviteCode = (text: string): boolean => [INVITE_PREFIX, DRIVE_INVITE_PREFIX].some((prefix) => text.trim().startsWith(prefix))

export const isDriveInvite = (inviteCode: string): boolean => inviteCode.trim().startsWith(DRIVE_INVITE_PREFIX)
