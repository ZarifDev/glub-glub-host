import { gitBlobSha } from '../github/git-blob-sha'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import type { LocalFile, LocalFiles } from './local-files'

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

  // Transfers learn hashes before GitHub confirms the commit.
  fork(): HashCache {
    return new HashCache(new Map(this.entries))
  }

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

  retainWhere(isKept: (repoPath: string) => boolean): void {
    for (const path of this.entries.keys()) if (!isKept(path)) this.entries.delete(path)
  }

  /** After a full sync the entries are exactly the synced files, so they double as the last synced state. */
  syncedShas(): Map<string, { sha: string }> {
    return new Map([...this.entries].map(([path, { sha }]) => [path, { sha }]))
  }

  /**
   * Whether `files` still hold the synced contents. A touched file of the same size is hashed; when its
   * content is unchanged the new stamp is kept, so it is not read again.
   */
  async isUnchanged(files: LocalFiles, signal?: AbortSignal): Promise<boolean> {
    if ([...this.entries.keys()].some((path) => !files.has(path))) return false
    for (const [path, file] of files) {
      const entry = this.entries.get(path)
      if (!entry || entry.size !== file.size) return false
      if (entry.mtimeMs === file.mtimeMs) continue
      signal?.throwIfAborted()
      if (gitBlobSha(await file.read()) !== entry.sha) return false
      this.remember(path, file, entry.sha)
    }
    return true
  }

  save(path: string): Promise<void> {
    return writeJsonAtomic(path, Object.fromEntries(this.entries))
  }
}
