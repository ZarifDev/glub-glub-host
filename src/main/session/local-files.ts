import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { gitBlobSha } from '../github/git-blob-sha'
import { isIgnoredPath } from './sync-paths'

export interface LocalFile {
  sha: string
  size: number
  read(): Promise<Buffer>
}

export type FileSet = Map<string, LocalFile>

export function inMemoryFile(content: Buffer): LocalFile {
  return { sha: gitBlobSha(content), size: content.length, read: async () => content }
}

async function listFilePaths(rootDir: string): Promise<string[]> {
  try {
    const entries = await readdir(rootDir, { recursive: true, withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

export async function listLocalFiles(rootDir: string, repoPrefix = ''): Promise<FileSet> {
  const files: FileSet = new Map()
  for (const absolutePath of await listFilePaths(rootDir)) {
    const repoPath = repoPrefix + relative(rootDir, absolutePath).split(sep).join('/')
    if (isIgnoredPath(repoPath)) continue
    const content = await readFile(absolutePath)
    files.set(repoPath, { sha: gitBlobSha(content), size: content.length, read: () => readFile(absolutePath) })
  }
  return files
}
