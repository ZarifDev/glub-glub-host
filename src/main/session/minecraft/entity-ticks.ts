import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { backupSettings } from '../../mods/settings-backups'
import { isMissingFileError, PARTIAL_FILE_SUFFIX, readFileIfExists, writeFileAtomic } from '../../storage/stored-file'
import { withoutDynamicDistances, withNearbyTicks } from './servercore-tuning'

const BLOCKS_PER_CHUNK = 16
const NEARBY_BLOCKS = MIN_CHUNK_DISTANCE * BLOCKS_PER_CHUNK
const TICK_SETTINGS = 'DoesPotatoTickConfig."Entity Ticking Settings"'
const DISTANCE = `[${TICK_SETTINGS}."Distance Settings"]`
const EXCEPTIONS = `[${TICK_SETTINGS}."Always Tick Settings".Entities."Fast Ignore"]`

function withProjectileTicks(config: string): string {
  let section = ''
  return config.replace(/^[^\r\n]+/gm, (line) => {
    if (line.trimStart().startsWith('[')) section = line.trim()
    if (section === EXCEPTIONS) {
      return line.replace(/^(\s*(?:ProjectilesAlwaysTick|ProjectileTargetsAlwaysTick)\s*=\s*)false(?=\s*(?:#.*)?$)/, '$1true')
    }
    if (section !== DISTANCE) return line
    return line.replace(/^(\s*MaxTickableChunkDistanceIn(?:HorizontalWidth|VerticalHeight)\s*=\s*)([1-9]\d*)(?=\s*(?:#.*)?$)/,
      (match, prefix, chunks) => Number(chunks) < MIN_CHUNK_DISTANCE ? prefix + MIN_CHUNK_DISTANCE : match)
  })
}

const policies = [
  { parts: ['config', 'servercore', 'config.yml'], adjust: (text: string) => withNearbyTicks(withoutDynamicDistances(text), NEARBY_BLOCKS) },
  { parts: ['config', 'doespotatotick-common.toml'], adjust: withProjectileTicks }
]

async function isSafeConfig(gameDir: string, parts: string[]): Promise<boolean> {
  let parent = gameDir
  for (const folder of parts.slice(0, -1)) {
    parent = join(parent, folder)
    if (!(await lstat(parent)).isDirectory()) return false
  }
  const path = join(gameDir, ...parts)
  if (!(await lstat(path)).isFile()) return false
  // Never follow a partial file left by another writer, including a hard link.
  try {
    await lstat(path + PARTIAL_FILE_SUFFIX)
    return false
  } catch (error) {
    if (isMissingFileError(error)) return true
    throw error
  }
}

export async function protectEntityTicks(gameDir: string, shouldPause?: () => Promise<boolean>): Promise<void> {
  for (const { parts, adjust } of policies) {
    const file = join(...parts)
    const path = join(gameDir, file)
    try {
      if (!(await isSafeConfig(gameDir, parts))) continue
      const original = await readFileIfExists(path)
      if (!original) continue
      const text = original.toString('utf8')
      if (!Buffer.from(text).equals(original)) continue
      const adjusted = adjust(text)
      if (adjusted === text) continue
      if (await shouldPause?.()) return
      await backupSettings(path, gameDir, file)
      if (await shouldPause?.()) return
      if (!(await isSafeConfig(gameDir, parts))) continue
      if (!(await readFileIfExists(path))?.equals(original)) continue
      await writeFileAtomic(path, adjusted)
      console.log('Simulação próxima ajustada', file)
    } catch (error) {
      if (!isMissingFileError(error)) console.warn('Ajuste de entidades mantido', file, error)
    }
  }
}
