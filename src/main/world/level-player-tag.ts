/**
 * Just enough NBT to move the singleplayer player out of level.dat without decoding anything else:
 * entries are located by skipping payloads, and cut out as raw bytes, so the rest stays byte for byte.
 */
const TAG_END = 0
const TAG_LONG = 4
const TAG_LIST = 9
const TAG_COMPOUND = 10
const TAG_INT_ARRAY = 11
const FIXED_PAYLOAD_BYTES: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 4, 6: 8 }
const ARRAY_ELEMENT_BYTES: Record<number, number> = { 7: 1, 11: 4, 12: 8 }
const TAG_STRING = 8
const UUID_INTS = 4
const DATA_TAG = 'Data'
const PLAYER_TAG = 'Player'
const UUID_TAG = 'UUID'

interface NbtEntry {
  type: number
  name: string
  start: number
  payloadStart: number
  end: number
}

class MalformedNbtError extends Error {}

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

function readCompound(nbt: Buffer, offset: number): { entries: NbtEntry[]; end: number } {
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

const findEntry = (entries: NbtEntry[], name: string, type: number): NbtEntry | undefined =>
  entries.find((entry) => entry.name === name && entry.type === type)

const hex = (value: bigint): string => BigInt.asUintN(64, value).toString(16).padStart(16, '0')

function formatUuid(most: bigint, least: bigint): string {
  const digits = hex(most) + hex(least)
  return [digits.slice(0, 8), digits.slice(8, 12), digits.slice(12, 16), digits.slice(16, 20), digits.slice(20)].join('-')
}

/** Since 1.16 an int array of four; before that two longs. */
function readPlayerUuid(nbt: Buffer, player: NbtEntry): string | undefined {
  const { entries } = readCompound(nbt, player.payloadStart)
  const ints = findEntry(entries, UUID_TAG, TAG_INT_ARRAY)
  if (ints && nbt.readInt32BE(ints.payloadStart) === UUID_INTS) {
    const word = (index: number): bigint => BigInt(nbt.readUInt32BE(ints.payloadStart + 4 + index * 4))
    return formatUuid((word(0) << 32n) | word(1), (word(2) << 32n) | word(3))
  }
  const most = findEntry(entries, 'UUIDMost', TAG_LONG)
  const least = findEntry(entries, 'UUIDLeast', TAG_LONG)
  if (!most || !least) return undefined
  return formatUuid(nbt.readBigInt64BE(most.payloadStart), nbt.readBigInt64BE(least.payloadStart))
}

export interface DetachedPlayer {
  /** level.dat without the Player tag. */
  level: Buffer
  /** The same compound as a standalone player file, named by `uuid`. */
  player: Buffer
  uuid: string
}

/** Undefined when level.dat holds no singleplayer player, or one without a UUID to name its file. */
export function detachPlayer(level: Buffer): DetachedPlayer | undefined {
  try {
    if (level.readUInt8(0) !== TAG_COMPOUND) return undefined
    const rootPayload = 3 + level.readUInt16BE(1)
    const data = findEntry(readCompound(level, rootPayload).entries, DATA_TAG, TAG_COMPOUND)
    if (!data) return undefined
    const player = findEntry(readCompound(level, data.payloadStart).entries, PLAYER_TAG, TAG_COMPOUND)
    if (!player) return undefined
    const uuid = readPlayerUuid(level, player)
    if (!uuid) return undefined
    const unnamedRoot = Buffer.from([TAG_COMPOUND, 0, 0])
    return {
      level: Buffer.concat([level.subarray(0, player.start), level.subarray(player.end)]),
      player: Buffer.concat([unnamedRoot, level.subarray(player.payloadStart, player.end)]),
      uuid
    }
  } catch (error) {
    if (error instanceof MalformedNbtError || error instanceof RangeError) return undefined
    throw error
  }
}
