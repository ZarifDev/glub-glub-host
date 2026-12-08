import { safeStorage } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import type { GroupInvite, LocalProfile } from '../shared/contract'
import { getProfilePath } from './app-paths'

interface InviteSecrets {
  token: string
  radminPassword: string
}

type StoredInvite = Omit<GroupInvite, keyof InviteSecrets> & { encryptedSecrets: string }

interface StoredProfile extends Omit<LocalProfile, 'invite'> {
  invite?: StoredInvite
}

const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false }

function encryptSecrets(secrets: InviteSecrets): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Criptografia do Windows indisponível')
  return safeStorage.encryptString(JSON.stringify(secrets)).toString('base64')
}

function decryptSecrets(encryptedSecrets: string): InviteSecrets {
  return JSON.parse(safeStorage.decryptString(Buffer.from(encryptedSecrets, 'base64'))) as InviteSecrets
}

function toStored(profile: LocalProfile): StoredProfile {
  const { invite, ...rest } = profile
  if (!invite) return rest
  const { token, radminPassword, ...publicFields } = invite
  return { ...rest, invite: { ...publicFields, encryptedSecrets: encryptSecrets({ token, radminPassword }) } }
}

function fromStored(stored: StoredProfile): LocalProfile {
  const { invite, ...rest } = stored
  if (!invite) return rest
  const { encryptedSecrets, ...publicFields } = invite
  return { ...rest, invite: { ...publicFields, ...decryptSecrets(encryptedSecrets) } }
}

export async function loadProfile(): Promise<LocalProfile> {
  const path = getProfilePath()
  if (!existsSync(path)) return EMPTY_PROFILE
  return fromStored(JSON.parse(await readFile(path, 'utf8')) as StoredProfile)
}

export async function saveProfile(profile: LocalProfile): Promise<void> {
  await writeFile(getProfilePath(), JSON.stringify(toStored(profile), null, 2))
}
