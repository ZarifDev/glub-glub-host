import { findEntry, findLevelData, MalformedNbtError, readCompound, TAG_COMPOUND, type NbtEntry } from './nbt'

/**
 * Moves the singleplayer player out of level.dat: it is cut out as raw bytes, so the rest stays byte for byte.
 */
const TAG_LONG = 4
const TAG_INT_ARRAY = 11
const UUID_INTS = 4
const PLAYER_TAG = 'Player'
const UUID_TAG = 'UUID'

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
    const data = findLevelData(level)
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
