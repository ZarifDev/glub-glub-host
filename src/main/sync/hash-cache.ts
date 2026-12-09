import { gitBlobSha } from '../github/git-blob-sha'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import type { LocalFile } from './local-files'

export type FileStamp = Pick<LocalFile, 'size' | 'mtimeMs'>

interface CachedHash {
  size: number
  mtimeMs: number
  sha: string
}

/** `content` is set only when resolving had to read the file, so the caller can upload it without reading again. */
export interface ResolvedFile {
  sha: string
  content?: Buffer
}

/** Git blob shas keyed by path and checked against size and mtime, so unchanged files are never read. */
export class HashCache {
  constructor(private readonly entries = new Map<string, CachedHash>()) {}

  static async load(path: string): Promise<HashCache> {
    try {
      const stored = await readJsonIfExists<Record<string, CachedHash>>(path)
      return new HashCache(new Map(Object.entries(stored ?? {})))
    } catch (error) {
      console.warn('Cache de hash ilegível, recomeçando', error)
      return new HashCache()
    }
  }

  peek(repoPath: string, file: FileStamp): string | undefined {
    const entry = this.entries.get(repoPath)
    return entry && entry.size === file.size && entry.mtimeMs === file.mtimeMs ? entry.sha : undefined
  }

  async resolve(repoPath: string, file: LocalFile): Promise<ResolvedFile> {
    const cached = this.peek(repoPath, file)
    if (cached) return { sha: cached }
    const content = await file.read()
    const sha = gitBlobSha(content)
    this.remember(repoPath, file, sha)
    return { sha, content }
  }

  remember(repoPath: string, stamp: FileStamp, sha: string): void {
    this.entries.set(repoPath, { size: stamp.size, mtimeMs: stamp.mtimeMs, sha })
  }

  retainOnly(repoPaths: ReadonlySet<string>): void {
    for (const path of this.entries.keys()) if (!repoPaths.has(path)) this.entries.delete(path)
  }

  save(path: string): Promise<void> {
    return writeJsonAtomic(path, Object.fromEntries(this.entries))
  }
}
