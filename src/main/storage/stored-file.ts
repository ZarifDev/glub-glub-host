import { access, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export const PARTIAL_FILE_SUFFIX = '.partial'

export const isMissingFileError = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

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

/** A crash or power cut mid-write leaves only the partial file behind, never a truncated target. */
export async function writeFileAtomic(path: string, content: Buffer | string): Promise<void> {
  const partialPath = path + PARTIAL_FILE_SUFFIX
  await mkdir(dirname(path), { recursive: true })
  // On disk before the rename, or a power cut could leave the new name with nothing in it.
  await writeFile(partialPath, content, { flush: true })
  await rename(partialPath, path)
}

export async function copyFileAtomic(source: string, target: string): Promise<void> {
  const partialPath = target + PARTIAL_FILE_SUFFIX
  await mkdir(dirname(target), { recursive: true })
  await cp(source, partialPath, { preserveTimestamps: true })
  await rename(partialPath, target)
}

export async function readJsonIfExists<T>(path: string): Promise<T | undefined> {
  const content = await readFileIfExists(path)
  return content === undefined ? undefined : (JSON.parse(content.toString('utf8')) as T)
}

export const writeJsonAtomic = (path: string, value: unknown): Promise<void> =>
  writeFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`)
