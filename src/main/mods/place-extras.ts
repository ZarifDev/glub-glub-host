import { readdir, readFile, rm } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { hashFile } from '../setup/download-file'
import { copyFileAtomic, isMissingFileError, writeFileAtomic } from '../storage/stored-file'
import { makeWorkFolder } from '../storage/work-folder'
import { adaptToFolder } from './folder-marks'
import { unzipInto } from './pack-archive'
import { isPackFolderFile, PLAYER_FOLDERS } from './pack-folders'
import { backupSettings } from './settings-backups'

/** What the pack last brought to a game folder, each file with its content's hash. */
export type ShippedExtras = Record<string, string>

const PLAYER_SET_FOLDERS = ['config', ...PLAYER_FOLDERS].map((folder) => `${folder}/`)
// The player's own bookmarks, kept by JEI among its settings.
const COLLECTED_FOLDER = 'config/jei/world/'

const isSetByPlayer = (file: string): boolean => PLAYER_SET_FOLDERS.some((folder) => file.startsWith(folder))

async function readIfThere(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

async function listFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries.filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll(sep, '/'))
}

/** A file the player may have changed is only replaced by news from the pack, with a copy kept. */
async function placeOne(source: string, gameDir: string, file: string, isNews: boolean): Promise<void> {
  const target = join(gameDir, file)
  const own = await readIfThere(target)
  if (!own) return copyFileAtomic(source, target)
  const incoming = await readFile(source)
  if (incoming.equals(own)) return
  if (!isSetByPlayer(file)) return copyFileAtomic(source, target)
  if (!isNews || file.startsWith(COLLECTED_FOLDER)) return
  // What the game wrote about its own first run stays, or a pack made from another folder would ask it all again.
  const adapted = adaptToFolder(file, incoming, own) ?? incoming
  if (adapted.equals(own)) return
  await backupSettings(target, gameDir, file)
  await writeFileAtomic(target, adapted)
}

/**
 * Brings the pack's settings and scripts to a game folder without undoing what the player set there.
 * `shipped` is undefined when an older version placed the last ones: news cannot be told then, so what is there stays.
 */
export async function placeExtras(archive: string, gameDir: string, shipped: ShippedExtras | undefined, signal: AbortSignal): Promise<ShippedExtras> {
  const unpacked = await makeWorkFolder('mods')
  try {
    const content = join(unpacked, 'extras')
    await unzipInto(archive, content)
    const next: ShippedExtras = {}
    for (const file of (await listFiles(content)).filter(isPackFolderFile)) {
      signal.throwIfAborted()
      const source = join(content, file)
      next[file] = (await hashFile(source, 'sha1'))!
      await placeOne(source, gameDir, file, shipped !== undefined && next[file] !== shipped[file])
    }
    return next
  } finally {
    await rm(unpacked, { recursive: true, force: true })
  }
}

/** A file the pack no longer brings goes, with a copy kept of one the player may have changed. */
export async function removeExtra(gameDir: string, file: string): Promise<void> {
  if (file.startsWith(COLLECTED_FOLDER)) return
  const target = join(gameDir, file)
  if (isSetByPlayer(file) && (await readIfThere(target))) await backupSettings(target, gameDir, file)
  await rm(target, { force: true })
}
