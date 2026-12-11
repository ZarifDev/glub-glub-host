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
const INSTANCE_GAME_FOLDERS = ['minecraft', '.minecraft']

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

async function indexJarsByName(folders: string[]): Promise<Map<string, string[]>> {
  const index = new Map<string, string[]>()
  for (const folder of folders) {
    try {
      for (const name of await readdir(folder)) index.set(name, [...(index.get(name) ?? []), join(folder, name)])
    } catch (error) {
      if (!isMissingFileError(error)) throw error
    }
  }
  return index
}

/** Same name and size first, then the hash: a file is reused only when its content is the one published. */
export function createLocalModFinder(folders: string[]): FindLocalMod {
  let index: Promise<Map<string, string[]>> | undefined
  return async (file) => {
    index ??= indexJarsByName(folders)
    for (const path of (await index).get(file.name) ?? []) {
      if ((await stat(path)).size === file.size && (await hashFile(path, 'sha1')) === file.sha1) return path
    }
    return undefined
  }
}
