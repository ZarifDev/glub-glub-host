import { dirname } from 'node:path'
import { readJsonIfExists } from '../storage/stored-file'
import { APP_FOLDER_MARK } from './group-mods'
import { listLauncherModFolders } from './local-mod-finder'

/**
 * The game folders of the player's own launchers, plus those a game was seen running from. Only reads what was
 * written down: looking for open games costs CPU, and this is asked in the middle of matches.
 */
export async function listLauncherGameDirs(runningRecordPath: string): Promise<string[]> {
  try {
    const running = (await readJsonIfExists<string[]>(runningRecordPath)) ?? []
    const dirs = [...(await listLauncherModFolders()), ...running].map((modsFolder) => dirname(modsFolder))
    // The app's folders for other groups stay with their own server.
    return dirs.filter((dir) => !dir.toLowerCase().includes(APP_FOLDER_MARK))
  } catch (error) {
    // The app's own folders still get the server.
    console.warn('Pastas dos launchers não lidas', error)
    return []
  }
}
