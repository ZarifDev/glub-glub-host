import { chmod, copyFile, access, cp, mkdir, open, readFile, rename, rm, writeFile, stat } from 'node:fs/promises'
import { basename, dirname } from 'node:path'

export const PARTIAL_FILE_SUFFIX = '.partial'

export const isMissingFileError = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

export async function statIfExists(path: string) {
  try {
    return await stat(path)
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    if (isMissingFileError(error)) return false
    throw error
  }
}

export async function readFileIfExists(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

const writing = new Map<string, Promise<void>>()

/** Two writes of one file share its partial: at the same time, one would put in place what the other has half written. */
function inTurn(path: string, write: () => Promise<void>): Promise<void> {
  const turn = (writing.get(path) ?? Promise.resolve()).catch(() => undefined).then(write)
  writing.set(path, turn)
  return turn.finally(() => {
    if (writing.get(path) === turn) writing.delete(path)
  })
}

/** A crash or power cut mid-write leaves only the partial file behind, never a truncated target. */
export const writeFileAtomic = (path: string, content: Buffer | string): Promise<void> => inTurn(path, () => writeThroughPartial(path, content))

async function writeThroughPartial(path: string, content: Buffer | string): Promise<void> {
  const partialPath = path + PARTIAL_FILE_SUFFIX
  await mkdir(dirname(path), { recursive: true })
  // On disk before the rename, or a power cut could leave the new name with nothing in it.
  await writeFile(partialPath, content, { flush: true })
  await rename(partialPath, path)
}

/** On the disk before the name changes: a power cut may otherwise keep the name and lose the content. */
async function flushToDisk(path: string): Promise<void> {
  // A read-only source makes a read-only copy, which cannot be flushed.
  await chmod(path, 0o666)
  const file = await open(path, 'r+')
  try {
    await file.sync()
  } finally {
    await file.close()
  }
}

/** Whole or not there, but not yet on the disk: a power cut may leave it zeroed. For thousands at once, which someone checks after a restart. */
export const copyFileUnflushed = (source: string, target: string): Promise<void> =>
  inTurn(target, async () => {
    const partialPath = target + PARTIAL_FILE_SUFFIX
    await mkdir(dirname(target), { recursive: true })
    await copyFile(source, partialPath)
    await rename(partialPath, target)
  })

export const copyFileAtomic = (source: string, target: string): Promise<void> => inTurn(target, () => copyThroughPartial(source, target))

async function copyThroughPartial(source: string, target: string): Promise<void> {
  const partialPath = target + PARTIAL_FILE_SUFFIX
  await mkdir(dirname(target), { recursive: true })
  // Copying into a leftover would write through any other name it has, such as a shared mod.
  await rm(partialPath, { force: true })
  await cp(source, partialPath, { preserveTimestamps: true })
  await flushToDisk(partialPath)
  await rename(partialPath, target)
}

const DAMAGED_FILE_SUFFIX = '.damaged'

class DamagedFileError extends Error {
  constructor(path: string, cause: unknown) {
    super(`Arquivo estragado: ${basename(path)}`, { cause })
  }
}

/** Nothing but zeros, or nothing at all: what a power cut leaves of a file. */
export const isZeroed = (content: Buffer): boolean => content.every((byte) => byte === 0)

/** Only the start is read, which tells without loading a large file. */
export async function startsZeroed(path: string): Promise<boolean> {
  const file = await open(path)
  try {
    const head = Buffer.alloc(4)
    const { bytesRead } = await file.read(head, 0, head.length, 0)
    return isZeroed(head.subarray(0, bytesRead))
  } finally {
    await file.close()
  }
}

/** For the app's own files, which it can write again: a damaged one is set aside instead of stopping the app for good. */
export async function readOwnJson<T>(path: string): Promise<T | undefined> {
  try {
    return await readJsonIfExists<T>(path)
  } catch (error) {
    if (!(error instanceof DamagedFileError)) throw error
    console.warn('Arquivo estragado, guardado à parte', path, error)
    await rename(path, path + DAMAGED_FILE_SUFFIX)
    return undefined
  }
}

/** A file holding only zeros, as a power cut leaves behind, has nothing to keep and counts as absent. */
export async function readJsonIfExists<T>(path: string): Promise<T | undefined> {
  const text = (await readFileIfExists(path))?.toString('utf8').replaceAll('\0', '').trim()
  if (!text) return undefined
  try {
    return JSON.parse(text) as T
  } catch (error) {
    throw new DamagedFileError(path, error)
  }
}

export const writeJsonAtomic = (path: string, value: unknown): Promise<void> =>
  writeFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`)
