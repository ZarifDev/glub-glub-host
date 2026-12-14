import { describe, expect, it } from 'vitest'
import { detachPlayer, forgetSingleplayerOwner, readLevelName } from './level-player-tag'

const name = (text: string): Buffer => {
  const bytes = Buffer.from(text)
  const length = Buffer.alloc(2)
  length.writeUInt16BE(bytes.length)
  return Buffer.concat([length, bytes])
}
const tag = (type: number, tagName: string, payload: Buffer): Buffer => Buffer.concat([Buffer.from([type]), name(tagName), payload])
const int = (value: number): Buffer => {
  const bytes = Buffer.alloc(4)
  bytes.writeInt32BE(value)
  return bytes
}
const END = Buffer.from([0])
const compound = (...entries: Buffer[]): Buffer => Buffer.concat([...entries, END])

const uuidPayload = Buffer.concat([int(4), int(0x11223344), int(0x55667788), int(-0x66778899), int(0x0a0b0c0d)])
const inventory = tag(9, 'Inventory', Buffer.concat([Buffer.from([8]), int(1), name('diamante')]))
const playerPayload = compound(tag(11, 'UUID', uuidPayload), inventory)
const before = tag(3, 'DataVersion', int(4000))
const after = tag(8, 'LevelName', name('Amigos'))

describe('forgetSingleplayerOwner', () => {
  it('drops the pointer to the last singleplayer player and nothing else', () => {
    const level = (...entries: Buffer[]) => tag(10, '', compound(tag(10, 'Data', compound(...entries))))
    expect(forgetSingleplayerOwner(level(before, tag(11, 'singleplayer_uuid', uuidPayload), after))).toEqual(level(before, after))
    expect(forgetSingleplayerOwner(level(before, after))).toBeUndefined()
  })
})

describe('detachPlayer', () => {
  it('moves the Player compound out and leaves every other byte as it was', () => {
    const level = tag(10, '', compound(tag(10, 'Data', compound(before, tag(10, 'Player', playerPayload), after))))
    const detached = detachPlayer(level)
    expect(detached?.uuid).toBe('11223344-5566-7788-9988-77670a0b0c0d')
    expect(detached?.level).toEqual(tag(10, '', compound(tag(10, 'Data', compound(before, after)))))
    expect(detached?.player).toEqual(Buffer.concat([Buffer.from([10, 0, 0]), playerPayload]))
  })

  it('leaves a level.dat without a singleplayer player alone', () => {
    expect(detachPlayer(tag(10, '', compound(tag(10, 'Data', compound(before, after)))))).toBeUndefined()
    expect(detachPlayer(Buffer.from([10, 0]))).toBeUndefined()
  })
})

