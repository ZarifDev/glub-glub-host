import type { Group } from '../../shared/contract'

const INVITE_PREFIX = 'ggh1.'
const INVALID_MESSAGE = 'Código de convite inválido'
const missingFieldMessage = (label: string): string => `Convite sem ${label}`

/** The world folder is chosen per PC and the EasyTier network is read from the repository after the owner adds the login. */
type InvitedGroup = Pick<Group, 'owner' | 'name' | 'radminNetwork' | 'radminPassword'>

const FIELD_LABELS: Record<keyof InvitedGroup, string> = {
  owner: 'dono do repositório',
  name: 'repositório',
  radminNetwork: 'rede do Radmin',
  radminPassword: 'senha do Radmin'
}
const OPTIONAL_FIELDS = new Set<keyof InvitedGroup>(['radminPassword'])

export function encodeInvite({ owner, name, radminNetwork, radminPassword }: Group): string {
  const json = JSON.stringify({ owner, name, radminNetwork, radminPassword })
  return INVITE_PREFIX + Buffer.from(json, 'utf8').toString('base64url')
}

function parsePayload(payload: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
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
  return group
}

export function decodeInvite(code: string): Group {
  const trimmed = code.trim()
  if (!trimmed.startsWith(INVITE_PREFIX)) throw new Error(INVALID_MESSAGE)
  return readGroup(parsePayload(trimmed.slice(INVITE_PREFIX.length)))
}
