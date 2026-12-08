import { describe, expect, it } from 'vitest'
import { encodeBeaconMessage, parseBeaconMessage } from './beacon-message'

const invite = { owner: 'amigos', repo: 'mundo', radminNetwork: 'rede-mine', radminPassword: '' }

const packetOf = (value: unknown): Buffer => Buffer.from(JSON.stringify(value))

describe('beacon messages', () => {
  it('round-trips every kind', () => {
    const payloads = [
      { kind: 'announce', invite, playerName: 'Ana', isOwner: true },
      { kind: 'join-request', owner: 'amigos', repo: 'mundo', login: 'bia', playerName: 'Bia' },
      { kind: 'join-answer', owner: 'amigos', repo: 'mundo', login: 'bia', isAccepted: false }
    ] as const
    for (const payload of payloads) {
      expect(parseBeaconMessage(encodeBeaconMessage(payload, 'instancia-a'))).toEqual({ ...payload, senderId: 'instancia-a' })
    }
  })

  it('drops fields outside the message', () => {
    const packet = packetOf({ protocol: 1, senderId: 'a', kind: 'announce', invite: { ...invite, token: 'x' }, playerName: 'Ana', isOwner: false, extra: 1 })
    expect(parseBeaconMessage(packet)).toEqual({ kind: 'announce', senderId: 'a', invite, playerName: 'Ana', isOwner: false })
  })

  it('ignores garbage and other protocol versions', () => {
    const valid = { protocol: 1, senderId: 'a', kind: 'join-answer', owner: 'o', repo: 'r', login: 'l', isAccepted: true }
    expect(parseBeaconMessage(Buffer.from('não é json'))).toBeUndefined()
    expect(parseBeaconMessage(packetOf(null))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, protocol: 2 }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, kind: 'outro' }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, isAccepted: 'sim' }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, login: '' }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ protocol: 1, senderId: 'a', kind: 'announce', playerName: 'Ana', isOwner: true }))).toBeUndefined()
  })
})
