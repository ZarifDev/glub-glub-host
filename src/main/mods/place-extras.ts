import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { hashFile } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { copyFileUnflushed, isMissingFileError, isZeroed, pathExists, startsZeroed, writeFileAtomic } from '../storage/stored-file'
import type { FileHashes } from './extras-index'
import type { FetchedExtras } from './fetch-extras'
import { adaptToFolder } from './folder-marks'
import { rootOf, SMALL_FILES_CONCURRENCY } from './pack-folders'
import { backupSettings } from './settings-backups'

/** What the pack last brought to a game folder, each file with its content's hash. */
export type ShippedExtras = FileHashes

/** The pack's rules rather than anyone's taste, so they always end as the pack has them. In any other folder the player may have changed something. */
const RULES_FOLDERS = new Set(['defaultconfigs', 'kubejs', 'scripts'])
// The player's own bookmarks, kept by JEI among its settings.
const COLLECTED_FOLDER = 'config/jei/world/'

const isSetByPlayer = (file: string): boolean => !RULES_FOLDERS.has(rootOf(file))

async function readIfThere(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

/** A file the player may have changed is only replaced by news from the pack, with a copy kept. */
async function placeOne(source: string, gameDir: string, file: string, isNews: boolean): Promise<void> {
  const target = join(gameDir, file)
  const own = await readIfThere(target)
  if (!own || isZeroed(own)) return copyFileUnflushed(source, target)
  const incoming = await readFile(source)
  if (incoming.equals(own)) return
  if (!isSetByPlayer(file)) return copyFileUnflushed(source, target)
  if (!isNews || file.startsWith(COLLECTED_FOLDER)) return
  // What the game wrote about its own first run stays, or a pack made from another folder would ask it all again.
  const adapted = adaptToFolder(file, incoming, own) ?? incoming
  if (adapted.equals(own)) return
  await backupSettings(target, gameDir, file)
  await writeFileAtomic(target, adapted)
}

/**
 * Brings the pack's settings and scripts to a game folder without undoing what the player set there.
 * True when some file was written. `shipped` is undefined when an older version placed the last ones: news cannot be told then, so what is there stays.
 */
export async function placeExtras({ files, collect }: Pick<FetchedExtras, 'files' | 'collect'>, gameDir: string, shipped: ShippedExtras | undefined, signal: AbortSignal): Promise<boolean> {
  const isNews = (file: string): boolean => shipped !== undefined && files[file] !== shipped[file]
  const needed: string[] = []
  await runConcurrently(Object.keys(files), async (file) => {
    const own = await hashFile(join(gameDir, file), 'sha1')
    const isKept = own !== undefined && isSetByPlayer(file) && (!isNews(file) || file.startsWith(COLLECTED_FOLDER)) && !(await startsZeroed(join(gameDir, file)))
    if (own !== files[file] && !isKept) needed.push(file)
  }, signal, SMALL_FILES_CONCURRENCY)
  if (needed.length === 0) return false
  const content = await collect(needed)
  await runConcurrently(needed, async (file) => {
    if (await pathExists(join(content, file))) await placeOne(join(content, file), gameDir, file, isNews(file))
  }, signal, SMALL_FILES_CONCURRENCY)
  return true
}

/** A file the pack no longer brings goes, with a copy kept of one the player may have changed. */
export async function removeExtra(gameDir: string, file: string): Promise<void> {
  if (file.startsWith(COLLECTED_FOLDER)) return
  const target = join(gameDir, file)
  if (isSetByPlayer(file) && (await readIfThere(target))) await backupSettings(target, gameDir, file)
  await rm(target, { force: true })
}
