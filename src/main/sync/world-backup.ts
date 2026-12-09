import { cp, readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { pathExists } from '../storage/stored-file'
import { LEVEL_FILE, SESSION_LOCK_FILE } from '../world/world-files'
import { backupName, backupsToPrune } from './backup-retention'

/** Minecraft's lock file belongs to the open world only; a copy holding it would look already open. */
export const copyWorld = (source: string, target: string): Promise<void> =>
  cp(source, target, { recursive: true, filter: (path) => basename(path) !== SESSION_LOCK_FILE })

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number): Promise<void> {
  // An empty folder must not take the place of a real backup when the oldest is pruned.
  if (!(await pathExists(join(worldDir, LEVEL_FILE)))) return
  await copyWorld(worldDir, join(backupsDir, backupName(now), WORLD_FOLDER))
  const stale = backupsToPrune(await readdir(backupsDir), limit)
  await Promise.all(stale.map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
