import { cp, readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { pathExists } from '../storage/stored-file'

const KEPT_BACKUPS = 3
const LOCKED_WORLD_FILE = 'session.lock'

const backupFolderName = (now: Date): string => now.toISOString().slice(0, 19).replaceAll(':', '-')

export async function backupWorld(serverDir: string, backupsDir: string, now: Date): Promise<void> {
  const worldDir = join(serverDir, WORLD_FOLDER)
  if (!(await pathExists(worldDir))) return
  await cp(worldDir, join(backupsDir, backupFolderName(now), WORLD_FOLDER), {
    recursive: true,
    filter: (source) => basename(source) !== LOCKED_WORLD_FILE
  })
  // Folder names are ISO timestamps, so name order is age order.
  const backups = (await readdir(backupsDir)).sort().reverse()
  await Promise.all(backups.slice(KEPT_BACKUPS).map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
