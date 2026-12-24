import { copyFile, cp, lstat, mkdir, readdir, realpath, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { MIN_AGE_MS, WORK_MARKER } from '../storage/work-folder'
import { basename, join, relative, sep } from 'node:path'
import { isSameDate } from '../storage/copy-changed'
import { linkOrCopy } from '../storage/link-or-copy'
import { runConcurrently } from '../storage/run-concurrently'
import { WORLD_FOLDER } from '../group/repo-layout'
import { isMissingFileError, PARTIAL_FILE_SUFFIX, pathExists, statIfExists } from '../storage/stored-file'
import { LEVEL_FILE, SESSION_LOCK_FILE } from '../world/world-files'
import { backupDate, backupName, backupsToPrune } from './backup-retention'

/** Minecraft's lock file belongs to the open world only; a copy holding it would look already open. */
export const copyWorld = async (source: string, target: string, signal?: AbortSignal): Promise<void> =>
  // A world lent to a game is reached through a junction, which would be copied in its place.
  cp(await realpath(source), target, { recursive: true, filter: (path) => {
    signal?.throwIfAborted()
    return basename(path) !== SESSION_LOCK_FILE
  } })

/** The previous backup already holds most of the world: those files get a second name there instead of a second copy. */
async function reuseOrCopy(source: string, target: string, previous: string): Promise<void> {
  const [wanted, kept] = await Promise.all([stat(source), statIfExists(previous)])
  if (kept?.size === wanted.size && isSameDate(kept, wanted)) return linkOrCopy(previous, target)
  await copyFile(source, target)
}

async function copyWorldOver(source: string, target: string, previous: string, signal: AbortSignal): Promise<void> {
  const entries = await readdir(source, { recursive: true, withFileTypes: true })
  await mkdir(target)
  for (const entry of entries) if (entry.isDirectory()) await mkdir(join(target, relative(source, join(entry.parentPath, entry.name))), { recursive: true })
  await runConcurrently(
    entries.filter((entry) => entry.isFile() && entry.name !== SESSION_LOCK_FILE),
    async (entry) => {
      const file = relative(source, join(entry.parentPath, entry.name))
      await reuseOrCopy(join(source, file), join(target, file), join(previous, file))
    },
    signal
  )
}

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

async function discardInterruptedBackup(path: string, now: number): Promise<void> {
  const entries = await readdir(path, { withFileTypes: true })
  if (!entries.length) return rmdir(path)
  if (!entries.some((entry) => entry.name === WORK_MARKER && entry.isFile())) return
  if (entries.some((entry) => entry.name !== WORK_MARKER && (entry.name !== WORLD_FOLDER || !entry.isDirectory()))) return
  const folder = await lstat(path)
  if (!folder.isDirectory() || now - Math.max(folder.birthtimeMs, folder.mtimeMs) < MIN_AGE_MS) return
  if (await pathExists(join(path, WORLD_FOLDER, SESSION_LOCK_FILE))) return
  await rm(path, { recursive: true })
}

async function findLatestBackup(dir: string, before: string): Promise<string | undefined> {
  const names = (await readdir(dir)).filter((name) => name < before && backupDate(name)).sort().reverse()
  for (const name of names) if (await isBackupFolder(join(dir, name))) return join(dir, name)
  return undefined
}

async function listBackups(dir: string): Promise<string[]> {
  const names = await readdir(dir).catch((error: unknown) => {
    if (isMissingFileError(error)) return []
    throw error
  })
  const backups: string[] = []
  for (const name of names) if (backupDate(name) && (await isBackupFolder(join(dir, name)))) backups.push(name)
  return backups
}

/** The number chosen counts for all the folders together: changing where they go leaves the ones before in the other. */
export async function keepNewestBackups(dirs: string[], limit: number): Promise<void> {
  const kept = (await Promise.all(dirs.map(async (dir) => (await listBackups(dir)).map((name) => ({ name, path: join(dir, name) }))))).flat()
  const stale = new Set(backupsToPrune(kept.map(({ name }) => name), limit))
  for (const { name, path } of kept) if (stale.has(name)) await rm(path, { recursive: true })
}

async function pruneBackups(dir: string, now: Date, limit: number): Promise<void> {
  const current = backupName(now)
  const complete: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const { name } = entry
    const path = join(dir, name)
    if (name.endsWith(PARTIAL_FILE_SUFFIX) && backupDate(name.slice(0, -PARTIAL_FILE_SUFFIX.length))) {
      await discardInterruptedBackup(path, now.getTime()).catch((error) => console.warn('Backup parcial mantido', error))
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

export async function backupWorld(worldDir: string, backupsDir: string, now: Date, limit: number, signal?: AbortSignal): Promise<void> {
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
  const marker = join(partial, WORK_MARKER)
  try {
    await writeFile(marker, '', { flag: 'wx' })
    const latest = await findLatestBackup(dir, current)
    if (latest) await copyWorldOver(source, join(partial, WORLD_FOLDER), join(latest, WORLD_FOLDER), signal ?? new AbortController().signal)
    else await copyWorld(source, join(partial, WORLD_FOLDER), signal)
    await rm(marker)
    if (!(await isBackupFolder(partial))) throw new Error('Cópia do mundo incompleta')
    await rename(partial, target)
  } catch (error) {
    await rm(partial, { recursive: true, force: true })
    throw error
  }
  // A cleanup failure must not trigger a second full copy in the fallback folder.
  await pruneBackups(dir, now, limit).catch((error) => console.warn('Backups antigos mantidos', error))
}
