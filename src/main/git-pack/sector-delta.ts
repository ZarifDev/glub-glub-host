import { hash } from 'node:crypto'

/** Region files are made of these, and the game rewrites only the ones holding a chunk that changed. */
export const SECTOR_BYTES = 4096
const FINGERPRINT_BYTES = 12
// The most one copy instruction can carry in a git delta, rounded down to whole sectors.
export const MAX_COPY_BYTES = 0xffffff - (0xffffff % SECTOR_BYTES)
const MAX_INSERT_BYTES = 127
const COPY_FLAG = 0x80
// How many bytes a copy instruction has for each of its two numbers.
const COPY_OFFSET_BYTES = 4
const COPY_LENGTH_BYTES = 3

/** What is enough to know of a version already sent: its size and a fingerprint of each whole sector. */
export interface SectorMap {
  size: number
  fingerprints: Buffer
}

const fingerprintOf = (sector: Buffer): string => hash('sha1', sector, 'latin1').slice(0, FINGERPRINT_BYTES)

export function mapSectors(content: Buffer): SectorMap {
  const count = Math.floor(content.length / SECTOR_BYTES)
  const fingerprints = Buffer.alloc(count * FINGERPRINT_BYTES)
  for (let index = 0; index < count; index++) {
    fingerprints.write(fingerprintOf(content.subarray(index * SECTOR_BYTES, (index + 1) * SECTOR_BYTES)), index * FINGERPRINT_BYTES, 'latin1')
  }
  return { size: content.length, fingerprints }
}

/** Sizes in a pack and in a delta: seven bits at a time, lowest first. */
export function encodeSize(size: number): Buffer {
  const bytes: number[] = []
  let rest = size
  do {
    const low = rest % 0x80
    rest = Math.floor(rest / 0x80)
    bytes.push(rest > 0 ? low | 0x80 : low)
  } while (rest > 0)
  return Buffer.from(bytes)
}

export function encodeCopy(offset: number, length: number): Buffer {
  const operands = Buffer.alloc(COPY_OFFSET_BYTES + COPY_LENGTH_BYTES)
  operands.writeUIntLE(offset, 0, COPY_OFFSET_BYTES)
  operands.writeUIntLE(length, COPY_OFFSET_BYTES, COPY_LENGTH_BYTES)
  // Zeros are left out, and the flags tell which bytes were.
  const flags = operands.reduce((sum, byte, index) => (byte === 0 ? sum : sum | (1 << index)), COPY_FLAG)
  return Buffer.from([flags, ...operands.filter((byte) => byte !== 0)])
}

export function pushInsert(parts: Buffer[], content: Buffer): void {
  for (let start = 0; start < content.length; start += MAX_INSERT_BYTES) {
    const piece = content.subarray(start, start + MAX_INSERT_BYTES)
    parts.push(Buffer.from([piece.length]), piece)
  }
}

export interface SectorRun {
  /** Where it goes in the new version. */
  start: number
  length: number
  /** Where the old version has the same bytes; without it, they are new. */
  copiedFrom?: number
}

/** The new version as runs the old one already has and runs it lacks. */
export function compareSectors(content: Buffer, base: SectorMap): SectorRun[] {
  const baseFingerprint = (index: number): string => base.fingerprints.toString('latin1', index * FINGERPRINT_BYTES, (index + 1) * FINGERPRINT_BYTES)
  const offsets = new Map<string, number>()
  for (let index = base.fingerprints.length / FINGERPRINT_BYTES - 1; index >= 0; index--) offsets.set(baseFingerprint(index), index * SECTOR_BYTES)
  const runs: SectorRun[] = []
  for (let start = 0; start < content.length; start += SECTOR_BYTES) {
    const sector = content.subarray(start, start + SECTOR_BYTES)
    const last = runs.at(-1)
    const next = last?.copiedFrom === undefined ? undefined : last.copiedFrom + last.length
    const fingerprint = sector.length === SECTOR_BYTES ? fingerprintOf(sector) : ''
    // The sector right after the last one copied comes first: an equal one elsewhere would only break the run.
    const copiedFrom = next !== undefined && baseFingerprint(next / SECTOR_BYTES) === fingerprint && fingerprint !== '' ? next : offsets.get(fingerprint)
    if (last && copiedFrom === next) last.length += sector.length
    else runs.push({ start, length: sector.length, ...(copiedFrom !== undefined && { copiedFrom }) })
  }
  return runs
}

/** The runs as git writes them: copies of the version it already has, and the bytes it lacks. */
export function encodeSectorDelta(content: Buffer, base: SectorMap, runs: SectorRun[]): Buffer {
  const parts = [encodeSize(base.size), encodeSize(content.length)]
  for (const { start, length, copiedFrom } of runs) {
    if (copiedFrom === undefined) pushInsert(parts, content.subarray(start, start + length))
    else for (let done = 0; done < length; done += MAX_COPY_BYTES) parts.push(encodeCopy(copiedFrom + done, Math.min(length - done, MAX_COPY_BYTES)))
  }
  return Buffer.concat(parts)
}
