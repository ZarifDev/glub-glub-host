import { copyFile, lstat, mkdir, readdir, stat, utimes } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { runConcurrently } from './run-concurrently'

// Setting a file's date back loses a fraction of a millisecond.
const DATE_TOLERANCE_MS = 2

export const isSameDate = (first: { mtimeMs: number }, second: { mtimeMs: number }): boolean => Math.abs(first.mtimeMs - second.mtimeMs) <= DATE_TOLERANCE_MS

/** The target ends as a full copy would leave it, but only files that differ in size or date are written. */
export async function copyChangedFiles(source: string, target: string, signal: AbortSignal): Promise<void> {
  const entries = await readdir(source, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => !entry.isDirectory()).map((entry) => relative(source, join(entry.parentPath, entry.name)))
  await runConcurrently(files, async (file) => {
    const [from, to] = [join(source, file), join(target, file)]
    const wanted = await stat(from)
    if (!wanted.isFile()) return
    const current = await lstat(to).catch(() => undefined)
    if (current?.isFile() && current.size === wanted.size && isSameDate(current, wanted)) return
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to)
    // Last, so a copy cut short does not pass for a finished one.
    await utimes(to, wanted.atime, wanted.mtime)
  }, signal)
}
