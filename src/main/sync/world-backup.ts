import { cp, lstat, mkdir, readdir, realpath, rename, rm, rmdir } from 'node:fs/promises'
import { basename, join, sep } from 'node:path'
import { WORLD_FOLDER } from '../group/repo-layout'
import { isMissingFileError, PARTIAL_FILE_SUFFIX, pathExists } from '../storage/stored-file'
import { LEVEL_FILE, SESSION_LOCK_FILE } from '../world/world-files'
import { backupDate, backupName, backupsToPrune } from './backup-retention'

/** Minecraft's lock file belongs to the open world only; a copy holding it would look already open. */
export const copyWorld = async (source: string, target: string): Promise<void> =>
  // A world lent to a game is reached through a junction, which would be copied in its place.
  cp(await realpath(source), target, { recursive: true, filter: (path) => basename(path) !== SESSION_LOCK_FILE })

async function hasLevel(world: string): Promise<boolean> {
  try {
    if (!(await lstat(world)).isDirectory()) return false
    const level = await lstat(join(world, LEVEL_FILE))
    return level.isFile() && level.size > 0
  } catch (error) {
    if (isMissingFileError(error)) return false
    throw error
  }
}

async function isBackupFolder(path: string): Promise<boolean> {
  if (!(await lstat(path)).isDirectory()) return false
  const entries = await readdir(path)
  if (entries.length !== 1 || entries[0] !== WORLD_FOLDER) return false
  const world = join(path, WORLD_FOLDER)
  return (await hasLevel(world)) && !(await pathExists(join(world, SESSION_LOCK_FILE)))
}

async function pruneBackups(dir: string, current: string, limit: number): Promise<void> {
  const complete: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const { name } = entry
    const path = join(dir, name)
    if (name.endsWith(PARTIAL_FILE_SUFFIX) && backupDate(name.slice(0, -PARTIAL_FILE_SUFFIX.length))) {
      if (!(await readdir(path)).length) await rmdir(path)
    } else if (name <= current && backupDate(name) && (await isBackupFolder(path))) {
      complete.push(name)
    }
  }
  if (!complete.includes(current)) return
  for (const name of backupsToPrune(complete, limit)) {
    const path = join(dir, name)
    if (name < current && (await isBackupFolder(path))) await rm(path, { recursive: true })
  }
}

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number): Promise<void> {
  if (!(await pathExists(join(worldDir, LEVEL_FILE)))) return
  const source = await realpath(worldDir)
  if (!(await hasLevel(source))) return
  await mkdir(backupsDir, { recursive: true })
  if (!(await lstat(backupsDir)).isDirectory()) throw new Error('Pasta de backups redirecionada')
  const dir = await realpath(backupsDir)
  const backupRoot = (dir + sep).toLowerCase()
  const worldRoot = (source + sep).toLowerCase()
  if (backupRoot.startsWith(worldRoot) || worldRoot.startsWith(backupRoot)) {
    throw new Error('O mundo e os backups precisam de pastas separadas')
  }
  const current = backupName(now)
  const target = join(dir, current)
  const partial = target + PARTIAL_FILE_SUFFIX
  if (await pathExists(target)) throw new Error('Já existe uma cópia com esse horário')
  await mkdir(partial)
  try {
    await copyWorld(source, join(partial, WORLD_FOLDER))
    if (!(await isBackupFolder(partial))) throw new Error('Cópia do mundo incompleta')
    await rename(partial, target)
  } catch (error) {
    await rm(partial, { recursive: true, force: true })
    throw error
  }
  // A cleanup failure must not trigger a second full copy in the fallback folder.
  await pruneBackups(dir, current, limit).catch((error) => console.warn('Backups antigos mantidos', error))
}
