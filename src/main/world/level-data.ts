import { findEntry, findLevelData, MalformedNbtError, readCompound, type NbtEntry } from './nbt'

const TAG_BYTE = 1
const TAG_INT = 3
const TAG_STRING = 8

export function findDataEntry(level: Buffer, name: string, type: number): NbtEntry | undefined {
  const data = findLevelData(level)
  return data && findEntry(readCompound(level, data.payloadStart).entries, name, type)
}

/** A damaged or unknown level.dat is left as it is. */
export function readOrSkip<T>(read: () => T): T | undefined {
  try {
    return read()
  } catch (error) {
    if (error instanceof MalformedNbtError || error instanceof RangeError) return undefined
    throw error
  }
}

/** The name the game reports for the open world. */
export function readLevelName(level: Buffer): string | undefined {
  return readOrSkip(() => {
    const entry = findDataEntry(level, 'LevelName', TAG_STRING)
    return entry && level.toString('utf8', entry.payloadStart + 2, entry.end)
  })
}

/** As the game numbers it, from peaceful to hard. */
export function readDifficulty(level: Buffer): number | undefined {
  return readOrSkip(() => {
    const entry = findDataEntry(level, 'Difficulty', TAG_BYTE)
    return entry && level.readInt8(entry.payloadStart)
  })
}

/** As the game numbers it, from survival to spectator. */
export function readGameMode(level: Buffer): number | undefined {
  return readOrSkip(() => {
    const entry = findDataEntry(level, 'GameType', TAG_INT)
    return entry && level.readInt32BE(entry.payloadStart)
  })
}

export function readHardcore(level: Buffer): boolean | undefined {
  return readOrSkip(() => {
    const entry = findDataEntry(level, 'hardcore', TAG_BYTE)
    return entry && level.readInt8(entry.payloadStart) !== 0
  })
}
