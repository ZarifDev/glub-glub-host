import { lstat, readdir, readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { MIN_CHUNK_DISTANCE } from '../../../shared/initial-states'
import { backupSettings, SETTINGS_BACKUP_FOLDER } from '../../mods/settings-backups'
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

/** What earlier versions wrote over the pack's settings, kept only to recognize it. */
const OLD_ADJUSTMENTS = [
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

type OldAdjustment = (typeof OLD_ADJUSTMENTS)[number]
type PauseCheck = () => Promise<boolean>

async function readBackups(gameDir: string, file: string): Promise<string[]> {
  const folder = join(gameDir, SETTINGS_BACKUP_FOLDER, dirname(file))
  try {
    const names = (await readdir(folder)).filter((name) => name.startsWith(basename(file))).sort()
    return await Promise.all(names.map((name) => readFile(join(folder, name), 'utf8')))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

/** Undefined unless the file is still exactly as the app left it. */
async function findOriginal(text: string, { parts, adjust }: OldAdjustment, backupDirs: string[]): Promise<string | undefined> {
  const backups = (await Promise.all(backupDirs.map((dir) => readBackups(dir, join(...parts))))).flat()
  const original = backups.find((backup) => backup !== text && adjust(backup) === text)
  // Older versions also turned the automatic control on, so it stays off.
  return original && withoutDynamicDistances(original)
}

async function restoreConfigs(gameDir: string, backupDirs: string[], shouldPause?: PauseCheck): Promise<void> {
  for (const adjustment of OLD_ADJUSTMENTS) {
    const { parts } = adjustment
    const file = join(...parts)
    const path = join(gameDir, file)
    try {
      if (!(await isSafeConfig(gameDir, parts))) continue
      const current = await readFileIfExists(path)
      if (!current) continue
      const text = current.toString('utf8')
      if (!Buffer.from(text).equals(current)) continue
      const restored = await findOriginal(text, adjustment, backupDirs)
      if (restored === undefined || restored === text) continue
      if (await shouldPause?.()) return
      await backupSettings(path, gameDir, file)
      if (await shouldPause?.()) return
      if (!(await isSafeConfig(gameDir, parts))) continue
      if (!(await readFileIfExists(path))?.equals(current)) continue
      await writeFileAtomic(path, restored)
      console.log('Alcance das entidades devolvido ao do pack', file)
    } catch (error) {
      if (!isMissingFileError(error)) console.warn('Ajuste de entidades mantido', file, error)
    }
  }
}

/** Gives back the pack's settings that earlier versions of the app changed. */
export async function restoreEntityTicks(gameDirs: string[], shouldPause?: PauseCheck): Promise<void> {
  for (const dir of gameDirs) await restoreConfigs(dir, gameDirs, shouldPause)
}
