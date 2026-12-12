import { createHash } from 'node:crypto'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissingFileError } from '../storage/stored-file'
import { findGameFolder } from './game-folder'
import { MODS_FOLDER } from './pack-folders'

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

// Marks what was measured, so a signature saved by an earlier rule is not read as a change.
const SIGNATURE_KIND = 'jars:'

export const isComparableSignature = (signature: string): boolean => signature.startsWith(SIGNATURE_KIND)

/**
 * Changes when a mod enters, leaves or is replaced, without reading any file's content.
 * Settings are left out: the game rewrites them every time it is played.
 */
export async function readModsSignature(pickedFolder: string): Promise<string> {
  const gameDir = await findGameFolder(pickedFolder)
  const files = (await listFilesDeep(join(gameDir, MODS_FOLDER))).filter((file) => file.endsWith('.jar')).sort()
  const hash = createHash('sha1')
  for (const file of files) {
    const { size } = await stat(file)
    hash.update(`${file}|${size}\n`)
  }
  return SIGNATURE_KIND + hash.digest('hex')
}
