import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Group } from '../../shared/contract'
import { DRIVE_INVITE_PREFIX } from '../../shared/storage-account'

const INVITE_PREFIX = 'ggh2.'
const DRIVE_FOLDER_ID = /^[\w-]+$/
const CIPHER = 'aes-256-gcm'
const NONCE_BYTES = 12
const AUTH_TAG_BYTES = 16
// Not a secret, the source is public: it only keeps the Radmin password from being read off a pasted code.
const SCRAMBLE_KEY = createHash('sha256').update('glub-glub-host/invite').digest()
const INVALID_MESSAGE = 'Código de convite inválido'
const missingFieldMessage = (label: string): string => `Convite sem ${label}`

/** What each PC decides or reads on its own never travels in an invite. */
type InvitedGroup = Pick<Group, 'owner' | 'name' | 'radminNetwork' | 'radminPassword'>
// Both become folders on this PC, so neither may point anywhere else.
const UNSAFE_FOLDER_NAME = /[\\/:*?"<>|\x00-\x1f]|^\.+$/

const FIELD_LABELS: Record<keyof InvitedGroup, string> = {
  owner: 'dono do repositório',
  name: 'repositório',
  radminNetwork: 'rede do Radmin',
  radminPassword: 'senha do Radmin'
}
const OPTIONAL_FIELDS = new Set<keyof InvitedGroup>(['radminPassword'])

export function encodeInvite({ owner, name, radminNetwork, radminPassword, driveFolderId }: Group): string {
  const json = JSON.stringify({ owner, name, radminNetwork, radminPassword, driveFolderId })
  return (driveFolderId ? DRIVE_INVITE_PREFIX : INVITE_PREFIX) + scramble(json)
}

function scramble(text: string): string {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(CIPHER, SCRAMBLE_KEY, nonce)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url')
}

/** Throws when the code was cut or edited, which the authentication tag catches. */
function unscramble(payload: string): string {
  const bytes = Buffer.from(payload, 'base64url')
  const bodyStart = NONCE_BYTES + AUTH_TAG_BYTES
  const decipher = createDecipheriv(CIPHER, SCRAMBLE_KEY, bytes.subarray(0, NONCE_BYTES), { authTagLength: AUTH_TAG_BYTES })
  decipher.setAuthTag(bytes.subarray(NONCE_BYTES, bodyStart))
  return Buffer.concat([decipher.update(bytes.subarray(bodyStart)), decipher.final()]).toString('utf8')
}

function parsePayload(payload: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(unscramble(payload))
  } catch (error) {
    throw new Error(INVALID_MESSAGE, { cause: error })
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Error(INVALID_MESSAGE)
  return parsed as Record<string, unknown>
}

/** Keeps only the group fields, trimmed; throws naming the first missing one. */
function readGroup(payload: Record<string, unknown>): InvitedGroup {
  const group = {} as InvitedGroup
  for (const field of Object.keys(FIELD_LABELS) as (keyof InvitedGroup)[]) {
    const value = payload[field]
    const isMissing = typeof value !== 'string' || (value.trim() === '' && !OPTIONAL_FIELDS.has(field))
    if (isMissing) throw new Error(missingFieldMessage(FIELD_LABELS[field]))
    group[field] = value.trim()
  }
  if (UNSAFE_FOLDER_NAME.test(group.owner) || UNSAFE_FOLDER_NAME.test(group.name)) throw new Error(INVALID_MESSAGE)
  return group
}

export function decodeInvite(code: string): Group {
  const trimmed = code.trim()
  const prefix = [INVITE_PREFIX, DRIVE_INVITE_PREFIX].find((known) => trimmed.startsWith(known))
  if (!prefix) throw new Error(INVALID_MESSAGE)
  const payload = parsePayload(trimmed.slice(prefix.length))
  const group = readGroup(payload)
  if (prefix === INVITE_PREFIX) return group
  const { driveFolderId } = payload
  if (typeof driveFolderId !== 'string' || !DRIVE_FOLDER_ID.test(driveFolderId)) throw new Error(INVALID_MESSAGE)
  return { ...group, driveFolderId }
}
