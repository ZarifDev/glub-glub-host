import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { compareSectors, encodeSectorDelta, mapSectors, SECTOR_BYTES } from './sector-delta'
import { applyPatch, encodePatch } from './world-patch'

const sectors = (count: number): Buffer => randomBytes(count * SECTOR_BYTES)

const CASES: [string, (old: Buffer) => Buffer][] = [
  ['nothing changed', (old) => Buffer.from(old)],
  ['one sector changed', (old) => Buffer.concat([old.subarray(0, 5 * SECTOR_BYTES), sectors(1), old.subarray(6 * SECTOR_BYTES)])],
  ['a chunk moved to the end', (old) => Buffer.concat([old.subarray(0, SECTOR_BYTES), sectors(2), old.subarray(3 * SECTOR_BYTES), old.subarray(SECTOR_BYTES, 3 * SECTOR_BYTES)])],
  ['the file shrank', (old) => Buffer.from(old.subarray(0, 4 * SECTOR_BYTES))],
  ['the last sector is cut short', (old) => Buffer.concat([old, randomBytes(100)])],
  ['everything is new', () => sectors(9)],
  ['it became empty', () => Buffer.alloc(0)]
]

/** What git does with a delta, by its documentation. */
function applyGitDelta(base: Buffer, delta: Buffer): Buffer {
  let at = 0
  const readSize = (): number => {
    let size = 0
    for (let shift = 0; ; shift += 7) {
      const byte = delta[at++]
      size += (byte & 0x7f) * 2 ** shift
      if (byte < 0x80) return size
    }
  }
  expect(readSize()).toBe(base.length)
  const size = readSize()
  const parts: Buffer[] = []
  while (at < delta.length) {
    const flags = delta[at++]
    if (flags < 0x80) {
      parts.push(delta.subarray(at, (at += flags)))
      continue
    }
    const operand = (first: number, count: number): number => {
      let value = 0
      for (let byte = 0; byte < count; byte++) if (flags & (1 << (first + byte))) value += delta[at++] * 2 ** (8 * byte)
      return value
    }
    const offset = operand(0, 4)
    const length = operand(4, 3)
    parts.push(base.subarray(offset, offset + length))
  }
  const result = Buffer.concat(parts)
  expect(result.length).toBe(size)
  return result
}

describe('a region told by what changed', () => {
  it.each(CASES)('comes out whole when %s', (_, change) => {
    const old = sectors(12)
    const next = change(old)
    const map = mapSectors(old)
    const runs = compareSectors(next, map)
    expect(applyGitDelta(old, encodeSectorDelta(next, map, runs)).equals(next)).toBe(true)
    const patch = encodePatch(next, runs)
    expect(applyPatch(old, patch.content).equals(next)).toBe(true)
    expect(applyGitDelta(next, patch.deltaOverTarget).equals(patch.content)).toBe(true)
  })

  it('carries only the new sectors', () => {
    const old = sectors(1000)
    const next = Buffer.concat([old.subarray(0, 500 * SECTOR_BYTES), sectors(3), old.subarray(503 * SECTOR_BYTES)])
    const runs = compareSectors(next, mapSectors(old))
    expect(encodePatch(next, runs).content.length).toBeLessThan(3 * SECTOR_BYTES + 100)
    expect(encodePatch(next, runs).deltaOverTarget.length).toBeLessThan(100)
  })

  it('refuses a patch cut short', () => {
    const old = sectors(4)
    const { content } = encodePatch(sectors(4), compareSectors(sectors(4), mapSectors(old)))
    expect(() => applyPatch(old, content.subarray(0, -1))).toThrow()
    expect(() => applyPatch(old, Buffer.from('x'))).toThrow()
  })
})
