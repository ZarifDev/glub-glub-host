import { cp, readdir, realpath, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { PARTIAL_FILE_SUFFIX, pathExists } from '../storage/stored-file'
import { LEVEL_FILE, SESSION_LOCK_FILE } from '../world/world-files'
import { backupName, backupsToPrune } from './backup-retention'

/** Minecraft's lock file belongs to the open world only; a copy holding it would look already open. */
export const copyWorld = async (source: string, target: string): Promise<void> =>
  // A world lent to a game is reached through a junction, which would be copied in its place.
  cp(await realpath(source), target, { recursive: true, filter: (path) => basename(path) !== SESSION_LOCK_FILE })

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number): Promise<void> {
  // An empty folder must not take the place of a real backup when the oldest is pruned.
  if (!(await pathExists(join(worldDir, LEVEL_FILE)))) return
  const target = join(backupsDir, backupName(now))
  // Named as partial until whole, so a copy cut short never counts as a backup nor takes the place of one.
  try {
    await copyWorld(worldDir, join(target + PARTIAL_FILE_SUFFIX, WORLD_FOLDER))
  } catch (error) {
    // Left there, a half copy would keep the disk that just failed full.
    await rm(target + PARTIAL_FILE_SUFFIX, { recursive: true, force: true })
    throw error
  }
  await rm(target, { recursive: true, force: true })
  await rename(target + PARTIAL_FILE_SUFFIX, target)
  const names = await readdir(backupsDir)
  const cutShort = names.filter((name) => name.endsWith(PARTIAL_FILE_SUFFIX))
  const stale = backupsToPrune(names.filter((name) => !cutShort.includes(name)), limit)
  await Promise.all([...cutShort, ...stale].map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
