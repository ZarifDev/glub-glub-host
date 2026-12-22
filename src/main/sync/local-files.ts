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

async function listFilePaths(rootDir: string, isRecursive: boolean): Promise<string[]> {
  try {
    const entries = await readdir(rootDir, { recursive: isRecursive, withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

interface ListOptions {
  repoPrefix?: string
  /** False when only what is right inside the folder may travel. */
  isRecursive?: boolean
}

export async function listLocalFiles(rootDir: string, { repoPrefix = '', isRecursive = true }: ListOptions = {}): Promise<LocalFiles> {
  const paths = (await listFilePaths(rootDir, isRecursive)).map((path) => ({ path, repoPath: repoPrefix + relative(rootDir, path).split(sep).join('/') }))
  const files = await Promise.all(
    paths.filter(({ repoPath }) => !isIgnoredPath(repoPath)).map(async ({ path, repoPath }) => {
      const { size, mtimeMs } = await stat(path)
      return [repoPath, diskFile(path, size, mtimeMs)] as const
    })
  )
  return new Map(files)
}
