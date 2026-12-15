import { describe, expect, it } from 'vitest'
import { encodeBeaconMessage, parseBeaconMessage, type AnnouncePayload } from './beacon-message'

const packetOf = (value: unknown): Buffer => Buffer.from(JSON.stringify(value))

const announce = { kind: 'announce', owner: 'amigos', repo: 'mundo', radminNetwork: 'rede-mine', playerName: 'Ana', isOwner: true } as const

describe('beacon messages', () => {
  it('round-trips every kind', () => {
    const payloads = [
      announce,
      { kind: 'join-request', owner: 'amigos', repo: 'mundo', login: 'bia', playerName: 'Bia' },
      { kind: 'join-answer', owner: 'amigos', repo: 'mundo', login: 'bia', isAccepted: false }
    ] as const
    for (const payload of payloads) {
      expect(parseBeaconMessage(encodeBeaconMessage(payload, 'instancia-a'))).toEqual({ ...payload, senderId: 'instancia-a' })
    }
  })

  it('carries the host activity and logins in the game', () => {
    const payload: AnnouncePayload = { ...announce, activity: 'stopping', loginsInGame: ['bia'] }
    expect(parseBeaconMessage(encodeBeaconMessage(payload, 'instancia-a'))).toMatchObject(payload)
  })

  it('never carries the Radmin password', () => {
    const leaked = { ...announce, radminPassword: 'segredo' } as typeof announce
    expect(encodeBeaconMessage(leaked, 'a').toString()).not.toContain('segredo')
  })

  it('ignores garbage and other protocol versions', () => {
    const valid = { protocol: 1, senderId: 'a', kind: 'join-answer', owner: 'o', repo: 'r', login: 'l', isAccepted: true }
    expect(parseBeaconMessage(Buffer.from('não é json'))).toBeUndefined()
    expect(parseBeaconMessage(packetOf(null))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, protocol: 2 }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, kind: 'outro' }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, isAccepted: 'sim' }))).toBeUndefined()
    expect(parseBeaconMessage(packetOf({ ...valid, login: '' }))).toBeUndefined()
  })
})
