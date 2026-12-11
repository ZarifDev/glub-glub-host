import { describe, expect, it } from 'vitest'
import { parseLevelVersion } from './level-version'
import { TAG_COMPOUND, TAG_STRING } from './nbt'

const text = (value: string): Buffer => Buffer.concat([Buffer.from([0, value.length]), Buffer.from(value)])
const entry = (type: number, name: string, payload: Buffer): Buffer => Buffer.concat([Buffer.from([type]), text(name), payload])
const compound = (...entries: Buffer[]): Buffer => Buffer.concat([...entries, Buffer.from([0])])
const levelWith = (...data: Buffer[]): Buffer => entry(TAG_COMPOUND, '', compound(entry(TAG_COMPOUND, 'Data', compound(...data))))

describe('parseLevelVersion', () => {
  it('reads the version name that saved the world', () => {
    const version = entry(TAG_COMPOUND, 'Version', compound(entry(TAG_STRING, 'Name', text('26.2'))))
    expect(parseLevelVersion(levelWith(version))).toBe('26.2')
  })

  it('answers undefined when the world records none', () => {
    expect(parseLevelVersion(levelWith())).toBeUndefined()
  })
})
