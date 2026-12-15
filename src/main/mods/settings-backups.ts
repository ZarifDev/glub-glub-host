import { lstat, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, sep } from 'node:path'
import { hashFile } from '../setup/download-file'
import { PARTIAL_FILE_SUFFIX } from '../storage/stored-file'

export const SETTINGS_BACKUP_FOLDER = 'glub-glub-backup'
// The newest copies of each file, whatever their age: a few passes back, for a copy noticed late.
export const KEPT_COPIES = 5
// And every copy of the last week, however many passes it had.
export const KEPT_AGE_MS = 7 * 24 * 60 * 60_000
// A copy cut short by a power cut is never used, and one this old is no copy in progress.
const LEFTOVER_AGE_MS = 24 * 60 * 60_000
// `<file>.<time in ms>`, as the app names each later copy of a file.
const VERSIONED = /^(.+)\.(\d{12,14})$/
// What one put together moved aside whole, often the only copy of it: never pruned.
const UNIFIED_FOLDER = /^unified-/
const UNSAFE_BACKUP_FOLDER = 'Pasta de backup inválida'

async function ensureBackupFolder(gameDir: string, file: string): Promise<string> {
  if (isAbsolute(file) || file.split(/[\\/]/).includes('..')) throw new Error(UNSAFE_BACKUP_FOLDER)
  let folder = gameDir
  for (const part of dirname(join(SETTINGS_BACKUP_FOLDER, file)).split(sep)) {
    folder = join(folder, part)
    await mkdir(folder, { recursive: true })
    if (!(await lstat(folder)).isDirectory()) throw new Error(UNSAFE_BACKUP_FOLDER)
  }
  return folder
}

export async function backupSettings(source: string, gameDir: string, file: string): Promise<void> {
  const folder = await ensureBackupFolder(gameDir, file)
  const target = join(folder, basename(file))
  const entries = await readdir(folder, { withFileTypes: true })
  const name = basename(target)
  const content = await readFile(source)
  for (const entry of entries) {
    if (!entry.isFile() || (entry.name !== name && VERSIONED.exec(entry.name)?.[1] !== name)) continue
    const previous = join(folder, entry.name)
    const saved = await lstat(previous)
    if (saved.isFile() && saved.nlink === 1 && saved.size === content.length && content.equals(await readFile(previous))) return
  }
  // A collision must never overwrite a different version, even within the same millisecond.
  let destination = target
  let timestamp = Date.now()
  for (;;) {
    try {
      await writeFile(destination, content, { flag: 'wx', flush: true })
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      destination = `${target}.${timestamp++}`
    }
  }
}

const ageOf = async (path: string, now: number): Promise<number> => {
  const { birthtimeMs, mtimeMs } = await stat(path)
  return now - Math.max(birthtimeMs || 0, mtimeMs)
}

async function pruneFolder(dir: string, now: number, removed: string[], isBusy: () => boolean): Promise<void> {
  if ((await lstat(dir)).isSymbolicLink()) return
  const entries = await readdir(dir, { withFileTypes: true })
  const versions = new Map<string, { name: string; time: number }[]>()
  for (const entry of entries) {
    if (isBusy()) return
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (dir.endsWith(SETTINGS_BACKUP_FOLDER) && UNIFIED_FOLDER.test(entry.name)) continue
      await pruneFolder(path, now, removed, isBusy)
      continue
    }
    if (!entry.isFile()) continue
    if (entry.name.endsWith(PARTIAL_FILE_SUFFIX) && VERSIONED.test(entry.name.slice(0, -PARTIAL_FILE_SUFFIX.length))) {
      if ((await ageOf(path, now)) >= LEFTOVER_AGE_MS && !isBusy()) {
        await rm(path)
        removed.push(path)
      }
      continue
    }
    // The first copy of a file has no time in its name and is always kept.
    const match = VERSIONED.exec(entry.name)
    if (!match) continue
    versions.set(match[1], [...(versions.get(match[1]) ?? []), { name: entry.name, time: Number(match[2]) }])
  }
  for (const copies of versions.values()) {
    const old = copies.sort((first, second) => second.time - first.time).slice(KEPT_COPIES)
    if (!old.length) continue
    const kept = new Map<string, string>()
    for (const { name } of copies.slice(0, KEPT_COPIES)) {
      if (isBusy()) return
      const path = join(dir, name)
      const hash = await hashFile(path, 'sha256')
      if (hash) kept.set(hash, path)
    }
    for (const { name, time } of old) {
      const path = join(dir, name)
      if (isBusy()) return
      if (now - time < KEPT_AGE_MS || (await ageOf(path, now)) < KEPT_AGE_MS) continue
      const hash = await hashFile(path, 'sha256')
      const duplicate = hash && kept.get(hash)
      if (!duplicate || (await hashFile(duplicate, 'sha256')) !== hash || isBusy()) continue
      await rm(path)
      removed.push(path)
    }
  }
}

/**
 * The copies the app keeps of settings, waypoints and maps it replaced, cut to the newest of each file. The first
 * copy of a file and what a merge moved aside are kept for good. Answers what was removed.
 */
export async function pruneSettingsBackups(gameDir: string, now = Date.now(), isBusy = () => false): Promise<string[]> {
  const removed: string[] = []
  try {
    await pruneFolder(join(gameDir, SETTINGS_BACKUP_FOLDER), now, removed, isBusy)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return removed
}
