import type { GroupInvite } from '../../shared/contract'

const INVITE_PREFIX = 'mcs1.'

const FIELD_LABELS: Record<keyof GroupInvite, string> = {
  owner: 'dono do repositório',
  repo: 'repositório',
  radminNetwork: 'rede do Radmin',
  radminPassword: 'senha do Radmin'
}
const OPTIONAL_FIELDS = new Set<keyof GroupInvite>(['radminPassword'])

export function encodeInvite(invite: GroupInvite): string {
  const { owner, repo, radminNetwork, radminPassword } = invite
  const json = JSON.stringify({ owner, repo, radminNetwork, radminPassword })
  return INVITE_PREFIX + Buffer.from(json, 'utf8').toString('base64url')
}

function parsePayload(payload: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch (error) {
    throw new Error('Código de convite corrompido', { cause: error })
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Error('Código de convite corrompido')
  return parsed as Record<string, unknown>
}

/** Keeps only the invite fields, trimmed; throws naming the first missing one. */
export function readInvite(payload: Record<string, unknown>): GroupInvite {
  const invite = {} as GroupInvite
  for (const field of Object.keys(FIELD_LABELS) as (keyof GroupInvite)[]) {
    const value = payload[field]
    const isMissing = typeof value !== 'string' || (value.trim() === '' && !OPTIONAL_FIELDS.has(field))
    if (isMissing) throw new Error(`Convite sem ${FIELD_LABELS[field]}`)
    invite[field] = value.trim()
  }
  return invite
}

export function decodeInvite(code: string): GroupInvite {
  const trimmed = code.trim()
  if (!trimmed.startsWith(INVITE_PREFIX)) throw new Error('Código de convite inválido')
  return readInvite(parsePayload(trimmed.slice(INVITE_PREFIX.length)))
}
