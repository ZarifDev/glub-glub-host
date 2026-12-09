import { cp, readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { pathExists } from '../storage/stored-file'
import { SESSION_LOCK_FILE } from '../world/world-files'
import { backupsToPrune } from './backup-retention'

const backupFolderName = (now: Date): string => now.toISOString().slice(0, 19).replaceAll(':', '-')

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number): Promise<void> {
  if (!(await pathExists(worldDir))) return
  await cp(worldDir, join(backupsDir, backupFolderName(now), WORLD_FOLDER), {
    recursive: true,
    filter: (source) => basename(source) !== SESSION_LOCK_FILE
  })
  const stale = backupsToPrune(await readdir(backupsDir), limit)
  await Promise.all(stale.map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
