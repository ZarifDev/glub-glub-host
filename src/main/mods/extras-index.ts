import { readdir, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { hashFile } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { isMissingFileError } from '../storage/stored-file'
import type { HashCache } from '../sync/hash-cache'
import { isPackFolderFile, SMALL_FILES_CONCURRENCY } from './pack-folders'

const compress = promisify(gzip)
const decompress = promisify(gunzip)
const SHA1_PATTERN = /^[\da-f]{40}$/
const INVALID_INDEX_MESSAGE = 'Lista de configurações inválida'

/** Each file's path inside the game folder, with the sha1 of its content. Dates say nothing: the game writes files again as they were. */
export type FileHashes = Record<string, string>

/** What the settings of a pack are made of: a whole archive and what changed since it was made. */
export interface ExtrasIndex {
  /** The sha1 of the archive. */
  base: string
  files: FileHashes
  /** On top of `files`; null for one that is gone. */
  changes: Record<string, string | null>
}

export function currentFiles({ files, changes }: Pick<ExtrasIndex, 'files' | 'changes'>): FileHashes {
  const current: FileHashes = {}
  for (const [file, hash] of Object.entries({ ...files, ...changes })) if (hash !== null) current[file] = hash
  return current
}

export function changesBetween(before: FileHashes, now: FileHashes): ExtrasIndex['changes'] {
  const changes: ExtrasIndex['changes'] = {}
  for (const file of Object.keys(now).sort()) if (before[file] !== now[file]) changes[file] = now[file]
  for (const file of Object.keys(before).sort()) if (!Object.hasOwn(now, file)) changes[file] = null
  return changes
}

export const encodeIndex = (index: ExtrasIndex): Promise<Buffer> => compress(JSON.stringify(index))

/** Written by whoever can push to the group, so no path may leave the folders of a pack. */
export async function decodeIndex(content: Buffer): Promise<ExtrasIndex> {
  const { base, files, changes } = JSON.parse((await decompress(content)).toString('utf8')) as Partial<ExtrasIndex>
  const entries = [...Object.entries(files ?? {}), ...Object.entries(changes ?? {})]
  const isValid = typeof base === 'string' && files && changes && entries.every(([file, hash]) => isPackFolderFile(file) && (hash === null || SHA1_PATTERN.test(hash)))
  if (!isValid) throw new Error(INVALID_INDEX_MESSAGE)
  return { base, files, changes }
}

async function listFiles(root: string, folder: string): Promise<string[]> {
  try {
    const entries = await readdir(join(root, folder), { recursive: true, withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll(sep, '/'))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

export interface HashedFiles {
  hashes: FileHashes
  sizes: Record<string, number>
}

/** With a cache, only what was written since is read. */
export async function hashFolders(root: string, folders: string[], signal: AbortSignal, cache?: HashCache): Promise<HashedFiles> {
  const found: HashedFiles = { hashes: {}, sizes: {} }
  for (const folder of folders) {
    await runConcurrently((await listFiles(root, folder)).filter(isPackFolderFile), async (file) => {
      const path = join(root, file)
      const { size, mtimeMs } = await stat(path)
      const hash = cache?.peek(path, { size, mtimeMs }) ?? (await hashFile(path, 'sha1'))
      // Deleted between being listed and being read.
      if (!hash) return
      cache?.remember(path, { size, mtimeMs }, hash)
      found.hashes[file] = hash
      found.sizes[file] = size
    }, signal, SMALL_FILES_CONCURRENCY)
  }
  return found
}
