import { basename, dirname, join } from 'node:path'
import { pathExists } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'

// Launchers such as Prism keep the game one level inside the instance folder.
const INSTANCE_GAME_FOLDERS = ['minecraft', '.minecraft']

/** Accepts the game folder, its mods folder or a launcher's instance folder. */
export async function findGameFolder(picked: string): Promise<string> {
  if (basename(picked).toLowerCase() === MODS_FOLDER) return dirname(picked)
  for (const folder of INSTANCE_GAME_FOLDERS) {
    if (await pathExists(join(picked, folder, MODS_FOLDER))) return join(picked, folder)
  }
  return picked
}
