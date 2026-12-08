import { describe, expect, it } from 'vitest'
import { encodeVarInt } from './server-list-ping'

describe('encodeVarInt', () => {
  it('encodes the Minecraft VarInt format', () => {
    expect([...encodeVarInt(0)]).toEqual([0x00])
    expect([...encodeVarInt(127)]).toEqual([0x7f])
    expect([...encodeVarInt(128)]).toEqual([0x80, 0x01])
    expect([...encodeVarInt(25565)]).toEqual([0xdd, 0xc7, 0x01])
    expect([...encodeVarInt(-1)]).toEqual([0xff, 0xff, 0xff, 0xff, 0x0f])
  })
})
