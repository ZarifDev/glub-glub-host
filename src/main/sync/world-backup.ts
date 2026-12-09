import { cp, readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { pathExists } from '../storage/stored-file'
import { LEVEL_FILE, SESSION_LOCK_FILE } from '../world/world-files'
import { backupName, backupsToPrune } from './backup-retention'

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number): Promise<void> {
  // An empty folder must not take the place of a real backup when the oldest is pruned.
  if (!(await pathExists(join(worldDir, LEVEL_FILE)))) return
  await cp(worldDir, join(backupsDir, backupName(now), WORLD_FOLDER), {
    recursive: true,
    filter: (source) => basename(source) !== SESSION_LOCK_FILE
  })
  const stale = backupsToPrune(await readdir(backupsDir), limit)
  await Promise.all(stale.map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
