import { safeStorage } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import type { GroupInvite, LocalProfile } from '../shared/contract'
import { getProfilePath, getTokenPath } from './app-paths'

type StoredInvite = Omit<GroupInvite, 'radminPassword'> & { encryptedRadminPassword: string }

interface StoredProfile extends Omit<LocalProfile, 'invite'> {
  invite?: StoredInvite
}

const EMPTY_PROFILE: LocalProfile = { playerName: '', hasAcceptedEula: false }

function encrypt(text: string): Buffer {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Criptografia do Windows indisponível')
  return safeStorage.encryptString(text)
}

const decrypt = (encrypted: Buffer): string => safeStorage.decryptString(encrypted)

function toStored(profile: LocalProfile): StoredProfile {
  const { invite, ...rest } = profile
  if (!invite) return rest
  const { radminPassword, ...publicFields } = invite
  return { ...rest, invite: { ...publicFields, encryptedRadminPassword: encrypt(radminPassword).toString('base64') } }
}

function fromStored(stored: StoredProfile): LocalProfile {
  const { invite, ...rest } = stored
  if (!invite) return rest
  const { encryptedRadminPassword, ...publicFields } = invite
  return { ...rest, invite: { ...publicFields, radminPassword: decrypt(Buffer.from(encryptedRadminPassword, 'base64')) } }
}

export async function loadProfile(): Promise<LocalProfile> {
  const path = getProfilePath()
  if (!existsSync(path)) return EMPTY_PROFILE
  return fromStored(JSON.parse(await readFile(path, 'utf8')) as StoredProfile)
}

export async function saveProfile(profile: LocalProfile): Promise<void> {
  await writeFile(getProfilePath(), JSON.stringify(toStored(profile), null, 2))
}

export async function saveToken(token: string): Promise<void> {
  await writeFile(getTokenPath(), encrypt(token))
}

export async function loadToken(): Promise<string | undefined> {
  const path = getTokenPath()
  if (!existsSync(path)) return undefined
  return decrypt(await readFile(path))
}

export async function clearToken(): Promise<void> {
  await rm(getTokenPath(), { force: true })
}
