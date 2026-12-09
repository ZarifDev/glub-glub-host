import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { isMissingFileError } from '../storage/stored-file'
import { isIgnoredPath } from './sync-paths'

/** Size and mtime identify the content for the hash cache; `read` is only called when the bytes are needed. */
export interface LocalFile {
  size: number
  mtimeMs: number
  read(): Promise<Buffer>
}

export type LocalFiles = Map<string, LocalFile>

export const diskFile = (path: string, size: number, mtimeMs: number): LocalFile => ({ size, mtimeMs, read: () => readFile(path) })

export const inMemoryFile = (content: Buffer): LocalFile => ({ size: content.length, mtimeMs: 0, read: async () => content })

async function listFilePaths(rootDir: string): Promise<string[]> {
  try {
    const entries = await readdir(rootDir, { recursive: true, withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

export async function listLocalFiles(rootDir: string, repoPrefix = ''): Promise<LocalFiles> {
  const files: LocalFiles = new Map()
  for (const absolutePath of await listFilePaths(rootDir)) {
    const repoPath = repoPrefix + relative(rootDir, absolutePath).split(sep).join('/')
    if (isIgnoredPath(repoPath)) continue
    const { size, mtimeMs } = await stat(absolutePath)
    files.set(repoPath, diskFile(absolutePath, size, mtimeMs))
  }
  return files
}
