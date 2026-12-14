import { findEntry, findLevelData, MalformedNbtError, readCompound, TAG_COMPOUND, type NbtEntry } from './nbt'

/**
 * Takes the singleplayer player out of level.dat: it is cut out as raw bytes, so the rest stays byte for byte.
 */
const TAG_LONG = 4
const TAG_STRING = 8
const TAG_INT_ARRAY = 11
const UUID_INTS = 4
const PLAYER_TAG = 'Player'
const OWNER_UUID_TAG = 'singleplayer_uuid'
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

const cutOut = (nbt: Buffer, entry: NbtEntry): Buffer => Buffer.concat([nbt.subarray(0, entry.start), nbt.subarray(entry.end)])

function findDataEntry(level: Buffer, name: string, type: number): NbtEntry | undefined {
  const data = findLevelData(level)
  return data && findEntry(readCompound(level, data.payloadStart).entries, name, type)
}

/** A damaged or unknown level.dat is left as it is. */
function readOrSkip<T>(read: () => T): T | undefined {
  try {
    return read()
  } catch (error) {
    if (error instanceof MalformedNbtError || error instanceof RangeError) return undefined
    throw error
  }
}

/** Since 26.1: level.dat without the pointer to whoever saved last. Undefined when there is none. */
export function forgetSingleplayerOwner(level: Buffer): Buffer | undefined {
  return readOrSkip(() => {
    const owner = findDataEntry(level, OWNER_UUID_TAG, TAG_INT_ARRAY)
    return owner && cutOut(level, owner)
  })
}

/** Undefined when level.dat holds no singleplayer player, or one without a UUID to name its file. */
export function detachPlayer(level: Buffer): DetachedPlayer | undefined {
  return readOrSkip(() => {
    const player = findDataEntry(level, PLAYER_TAG, TAG_COMPOUND)
    const uuid = player && readPlayerUuid(level, player)
    if (!player || !uuid) return undefined
    const unnamedRoot = Buffer.from([TAG_COMPOUND, 0, 0])
    return {
      level: cutOut(level, player),
      player: Buffer.concat([unnamedRoot, level.subarray(player.payloadStart, player.end)]),
      uuid
    }
  })
}

/** The name the game reports for the open world. */
export function readLevelName(level: Buffer): string | undefined {
  return readOrSkip(() => {
    const entry = findDataEntry(level, 'LevelName', TAG_STRING)
    return entry && level.toString('utf8', entry.payloadStart + 2, entry.end)
  })
}
