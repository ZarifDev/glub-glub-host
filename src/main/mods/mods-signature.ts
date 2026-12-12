import { createHash } from 'node:crypto'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissingFileError } from '../storage/stored-file'
import { findGameFolder } from './game-folder'
import { EXTRA_FOLDERS, MODS_FOLDER, PLAYER_FOLDERS } from './pack-folders'

async function listFilesDeep(folder: string): Promise<string[]> {
  try {
    const entries = await readdir(folder, { withFileTypes: true })
    const nested = await Promise.all(entries.map((entry) => (entry.isDirectory() ? listFilesDeep(join(folder, entry.name)) : [join(folder, entry.name)])))
    return nested.flat()
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

/** Changes whenever a mod or a settings file of the pack changes, without reading any file's content. */
export async function readModsSignature(pickedFolder: string): Promise<string> {
  const gameDir = await findGameFolder(pickedFolder)
  const folders = [MODS_FOLDER, ...EXTRA_FOLDERS, ...PLAYER_FOLDERS]
  const files = (await Promise.all(folders.map((folder) => listFilesDeep(join(gameDir, folder))))).flat().sort()
  const hash = createHash('sha1')
  for (const file of files) {
    const { size, mtimeMs } = await stat(file)
    hash.update(`${file}|${size}|${mtimeMs}\n`)
  }
  return hash.digest('hex')
}
