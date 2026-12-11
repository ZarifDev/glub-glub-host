import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { readFileIfExists } from '../storage/stored-file'
import { findEntry, findLevelData, readCompound, TAG_COMPOUND, TAG_STRING } from './nbt'
import { LEVEL_FILE } from './world-files'

export function parseLevelVersion(level: Buffer): string | undefined {
  const data = findLevelData(level)
  const version = data && findEntry(readCompound(level, data.payloadStart).entries, 'Version', TAG_COMPOUND)
  const name = version && findEntry(readCompound(level, version.payloadStart).entries, 'Name', TAG_STRING)
  return name && level.toString('utf8', name.payloadStart + 2, name.end)
}

/** Undefined for worlds older than 1.9, which record no version, or with a damaged level.dat. */
export async function readWorldVersion(worldDir: string): Promise<string | undefined> {
  const level = await readFileIfExists(join(worldDir, LEVEL_FILE))
  if (!level) return undefined
  try {
    return parseLevelVersion(gunzipSync(level))
  } catch (error) {
    console.warn('Versão do mundo não lida', error)
    return undefined
  }
}
