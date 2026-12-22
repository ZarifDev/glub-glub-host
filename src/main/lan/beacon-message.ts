import type { HostedActivity } from '../../shared/session-phases'

const BEACON_PROTOCOL_VERSION = 1

/** Announcements reach everyone on the Radmin networks, so they never carry the Radmin password. */
export interface AnnouncePayload {
  kind: 'announce'
  owner: string
  repo: string
  radminNetwork: string
  playerName: string
  isOwner: boolean
  /** Missing from older versions; shows which member is online. */
  login?: string
  /** Only for a group kept in Google Drive. */
  driveFolderId?: string
  /** Logins of the members the host has in the game; only the host fills it. */
  loginsInGame?: string[]
  activity?: HostedActivity
}

export interface JoinRequestPayload {
  kind: 'join-request'
  owner: string
  repo: string
  login: string
  playerName: string
}

export interface JoinAnswerPayload {
  kind: 'join-answer'
  owner: string
  repo: string
  login: string
  isAccepted: boolean
}

export type BeaconPayload = AnnouncePayload | JoinRequestPayload | JoinAnswerPayload

/** senderId lets an instance drop its own broadcasts, which loop back to it. */
export type BeaconMessage = BeaconPayload & { senderId: string }

type Fields = Record<string, unknown>

class MalformedMessageError extends Error {}

const FIELDS_BY_KIND: Record<BeaconPayload['kind'], string[]> = {
  announce: ['owner', 'repo', 'radminNetwork', 'playerName', 'isOwner', 'login', 'driveFolderId', 'loginsInGame', 'activity'],
  'join-request': ['owner', 'repo', 'login', 'playerName'],
  'join-answer': ['owner', 'repo', 'login', 'isAccepted']
}

/** Serializes only the fields of the message kind, so a richer object passed in cannot leak anything else. */
export function encodeBeaconMessage(payload: BeaconPayload, senderId: string): Buffer {
  const fields = Object.fromEntries(FIELDS_BY_KIND[payload.kind].map((key) => [key, (payload as unknown as Fields)[key]]))
  return Buffer.from(JSON.stringify({ protocol: BEACON_PROTOCOL_VERSION, senderId, kind: payload.kind, ...fields }), 'utf8')
}

function readText(fields: Fields, key: string): string {
  const value = fields[key]
  if (typeof value !== 'string' || value.trim() === '') throw new MalformedMessageError(key)
  return value.trim()
}

function readTexts(fields: Fields, key: string): string[] | undefined {
  const value = fields[key]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined
}

function readFlag(fields: Fields, key: string): boolean {
  const value = fields[key]
  if (typeof value !== 'boolean') throw new MalformedMessageError(key)
  return value
}

function readMessage(fields: Fields): BeaconMessage | undefined {
  if (fields.protocol !== BEACON_PROTOCOL_VERSION) return undefined
  const senderId = readText(fields, 'senderId')
  const owner = readText(fields, 'owner')
  const repo = readText(fields, 'repo')
  switch (fields.kind) {
    case 'announce':
      return {
        kind: 'announce',
        senderId,
        owner,
        repo,
        radminNetwork: readText(fields, 'radminNetwork'),
        playerName: readText(fields, 'playerName'),
        isOwner: readFlag(fields, 'isOwner'),
        login: typeof fields.login === 'string' ? fields.login : undefined,
        driveFolderId: typeof fields.driveFolderId === 'string' ? fields.driveFolderId : undefined,
        loginsInGame: readTexts(fields, 'loginsInGame'),
        ...(isHostedActivity(fields.activity) && { activity: fields.activity })
      }
    case 'join-request':
      return { kind: 'join-request', senderId, owner, repo, login: readText(fields, 'login'), playerName: readText(fields, 'playerName') }
    case 'join-answer':
      return { kind: 'join-answer', senderId, owner, repo, login: readText(fields, 'login'), isAccepted: readFlag(fields, 'isAccepted') }
    default:
      return undefined
  }
}

function isHostedActivity(value: unknown): value is HostedActivity {
  return value === 'starting' || value === 'open' || value === 'stopping' || value === 'transferring'
}

/** Anything on the port that is not a well-formed message of this protocol reads as undefined. */
export function parseBeaconMessage(packet: Buffer): BeaconMessage | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(packet.toString('utf8'))
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined
  try {
    return readMessage(parsed as Fields)
  } catch (error) {
    if (error instanceof MalformedMessageError) return undefined
    throw error
  }
}
