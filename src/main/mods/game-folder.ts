import { basename, dirname, join } from 'node:path'
import { INSTANCE_GAME_FOLDERS } from '../launcher/game-folders'
import { pathExists } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'

/** Accepts the game folder, its mods folder or a launcher's instance folder. */
export async function findGameFolder(picked: string): Promise<string> {
  if (basename(picked).toLowerCase() === MODS_FOLDER) return dirname(picked)
  for (const folder of INSTANCE_GAME_FOLDERS) {
    if (await pathExists(join(picked, folder, MODS_FOLDER))) return join(picked, folder)
  }
  return picked
}
