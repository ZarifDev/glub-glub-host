import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ModFile } from '../../shared/contract'
import { hashFile } from '../setup/download-file'
import { isMissingFileError } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'

/** Path of a jar already on this PC with exactly the bytes the list asks for. */
export type FindLocalMod = (file: ModFile) => Promise<string | undefined>

// Prism keeps the game in `minecraft` or `.minecraft` inside each instance.
export const INSTANCE_GAME_FOLDERS = ['minecraft', '.minecraft']

async function listFolders(parent: string): Promise<string[]> {
  try {
    return (await readdir(parent, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => join(parent, entry.name))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

/** The mods folders of the launchers players usually download packs with. */
export async function listLauncherModFolders(): Promise<string[]> {
  const appData = process.env['APPDATA'] ?? join(homedir(), 'AppData', 'Roaming')
  const prism = (await listFolders(join(appData, 'PrismLauncher', 'instances'))).flatMap((instance) =>
    INSTANCE_GAME_FOLDERS.map((folder) => join(instance, folder, MODS_FOLDER))
  )
  const curseForge = (await listFolders(join(homedir(), 'curseforge', 'minecraft', 'Instances'))).map((instance) => join(instance, MODS_FOLDER))
  const modrinth = (await listFolders(join(appData, 'ModrinthApp', 'profiles'))).map((profile) => join(profile, MODS_FOLDER))
  return [join(appData, '.minecraft', MODS_FOLDER), ...prism, ...curseForge, ...modrinth]
}

async function indexJarsBySize(folders: string[]): Promise<Map<number, string[]>> {
  const index = new Map<number, string[]>()
  for (const folder of folders) {
    try {
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (!entry.isFile()) continue
        const path = join(folder, entry.name)
        const { size } = await stat(path)
        index.set(size, [...(index.get(size) ?? []), path])
      }
    } catch (error) {
      if (!isMissingFileError(error)) throw error
    }
  }
  return index
}

/** Size narrows the candidates, then the hash decides: a file is reused only when its content is the one published, whatever its name. */
export function createLocalModFinder(folders: string[]): FindLocalMod {
  let index: Promise<Map<number, string[]>> | undefined
  return async (file) => {
    index ??= indexJarsBySize(folders)
    for (const path of (await index).get(file.size) ?? []) {
      if ((await hashFile(path, 'sha1')) === file.sha1) return path
    }
    return undefined
  }
}
