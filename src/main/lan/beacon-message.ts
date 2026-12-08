import type { GroupInvite } from '../../shared/contract'
import { readInvite } from '../group/invite-code'

const BEACON_PROTOCOL_VERSION = 1

export interface AnnouncePayload {
  kind: 'announce'
  invite: GroupInvite
  playerName: string
  isOwner: boolean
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

export function encodeBeaconMessage(payload: BeaconPayload, senderId: string): Buffer {
  return Buffer.from(JSON.stringify({ protocol: BEACON_PROTOCOL_VERSION, senderId, ...payload }), 'utf8')
}

function readText(fields: Fields, key: string): string {
  const value = fields[key]
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`campo ${key} inválido`)
  return value.trim()
}

function readFlag(fields: Fields, key: string): boolean {
  const value = fields[key]
  if (typeof value !== 'boolean') throw new Error(`campo ${key} inválido`)
  return value
}

function readMessage(fields: Fields): BeaconMessage | undefined {
  if (fields.protocol !== BEACON_PROTOCOL_VERSION) return undefined
  const senderId = readText(fields, 'senderId')
  switch (fields.kind) {
    case 'announce':
      return {
        kind: 'announce',
        senderId,
        invite: readInvite(fields.invite as Fields),
        playerName: readText(fields, 'playerName'),
        isOwner: readFlag(fields, 'isOwner')
      }
    case 'join-request':
      return {
        kind: 'join-request',
        senderId,
        owner: readText(fields, 'owner'),
        repo: readText(fields, 'repo'),
        login: readText(fields, 'login'),
        playerName: readText(fields, 'playerName')
      }
    case 'join-answer':
      return {
        kind: 'join-answer',
        senderId,
        owner: readText(fields, 'owner'),
        repo: readText(fields, 'repo'),
        login: readText(fields, 'login'),
        isAccepted: readFlag(fields, 'isAccepted')
      }
    default:
      return undefined
  }
}

/** Anything on the port that is not a well-formed message of this protocol reads as undefined. */
export function parseBeaconMessage(packet: Buffer): BeaconMessage | undefined {
  try {
    const parsed: unknown = JSON.parse(packet.toString('utf8'))
    if (typeof parsed !== 'object' || parsed === null) return undefined
    return readMessage(parsed as Fields)
  } catch {
    return undefined
  }
}
