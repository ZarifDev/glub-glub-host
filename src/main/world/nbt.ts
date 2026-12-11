/** Just enough NBT to locate entries by skipping payloads, without decoding anything else. */
export const TAG_STRING = 8
export const TAG_COMPOUND = 10

const TAG_END = 0
const TAG_LIST = 9
const FIXED_PAYLOAD_BYTES: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 4, 6: 8 }
const ARRAY_ELEMENT_BYTES: Record<number, number> = { 7: 1, 11: 4, 12: 8 }

export interface NbtEntry {
  type: number
  name: string
  start: number
  payloadStart: number
  end: number
}

export class MalformedNbtError extends Error {}

function payloadEnd(nbt: Buffer, offset: number, type: number): number {
  const fixed = FIXED_PAYLOAD_BYTES[type]
  if (fixed !== undefined) return offset + fixed
  const elementBytes = ARRAY_ELEMENT_BYTES[type]
  if (elementBytes !== undefined) return offset + 4 + nbt.readInt32BE(offset) * elementBytes
  if (type === TAG_STRING) return offset + 2 + nbt.readUInt16BE(offset)
  if (type === TAG_COMPOUND) return readCompound(nbt, offset).end
  if (type === TAG_LIST) {
    const elementType = nbt.readUInt8(offset)
    const count = nbt.readInt32BE(offset + 1)
    let cursor = offset + 5
    for (let index = 0; index < count; index++) cursor = payloadEnd(nbt, cursor, elementType)
    return cursor
  }
  throw new MalformedNbtError(`tipo ${type}`)
}

export function readCompound(nbt: Buffer, offset: number): { entries: NbtEntry[]; end: number } {
  const entries: NbtEntry[] = []
  let cursor = offset
  for (;;) {
    const type = nbt.readUInt8(cursor)
    if (type === TAG_END) return { entries, end: cursor + 1 }
    const nameLength = nbt.readUInt16BE(cursor + 1)
    const payloadStart = cursor + 3 + nameLength
    const name = nbt.toString('utf8', cursor + 3, payloadStart)
    const end = payloadEnd(nbt, payloadStart, type)
    entries.push({ type, name, start: cursor, payloadStart, end })
    cursor = end
  }
}

export const findEntry = (entries: NbtEntry[], name: string, type: number): NbtEntry | undefined =>
  entries.find((entry) => entry.name === name && entry.type === type)

/** The `Data` compound that holds everything in level.dat. */
export function findLevelData(level: Buffer): NbtEntry | undefined {
  if (level.readUInt8(0) !== TAG_COMPOUND) return undefined
  const rootPayload = 3 + level.readUInt16BE(1)
  return findEntry(readCompound(level, rootPayload).entries, 'Data', TAG_COMPOUND)
}
