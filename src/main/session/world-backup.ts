import { existsSync } from 'node:fs'
import { cp, readdir, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'

const KEPT_BACKUPS = 3
const LOCKED_WORLD_FILE = 'session.lock'

const backupFolderName = (now: Date): string => now.toISOString().slice(0, 19).replaceAll(':', '-')

export async function backupWorld(serverDir: string, now: Date): Promise<void> {
  const worldDir = join(serverDir, WORLD_FOLDER)
  if (!existsSync(worldDir)) return
  const backupsDir = join(dirname(serverDir), 'backups')
  await cp(worldDir, join(backupsDir, backupFolderName(now), WORLD_FOLDER), {
    recursive: true,
    filter: (source) => basename(source) !== LOCKED_WORLD_FILE
  })
  // Folder names are ISO timestamps, so name order is age order.
  const backups = (await readdir(backupsDir)).sort().reverse()
  await Promise.all(backups.slice(KEPT_BACKUPS).map((name) => rm(join(backupsDir, name), { recursive: true, force: true })))
}
