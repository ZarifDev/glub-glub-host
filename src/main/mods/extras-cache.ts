import { mkdir, readdir, readFile, rename, rm, stat, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModDownload } from '../../shared/contract'
import { downloadVerified, hashFile } from '../setup/download-file'
import { copyFileAtomic, isMissingFileError, PARTIAL_FILE_SUFFIX, pathExists } from '../storage/stored-file'
import { decodeIndex, type ExtrasIndex } from './extras-index'
import { ARCHIVE_SUFFIX, INDEX_SUFFIX } from './pack-extras'

// Room for the settings of a few packs. The last ones stay whatever their size.
const MAX_BYTES = 512 * 1024 * 1024
const ALWAYS_KEPT = 3

/** What was sent or downloaded of the packs' settings, once for every game folder and server of this PC. */
export class ExtrasCache {
  constructor(private readonly dir: string) {}

  async keep(path: string, sha1: string, suffix: string): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    await copyFileAtomic(path, this.pathOf(sha1, suffix))
    await this.dropOld()
  }

  has({ sha1 }: ModDownload, suffix: string): Promise<boolean> {
    return pathExists(this.pathOf(sha1, suffix))
  }

  /** The path of the file, downloaded only when this PC does not have it whole. */
  async open({ sha1 }: ModDownload, suffix: string, request: () => Promise<string | Request>, signal: AbortSignal): Promise<string> {
    const path = this.pathOf(sha1, suffix)
    if ((await hashFile(path, 'sha1')) !== sha1.toLowerCase()) {
      await mkdir(this.dir, { recursive: true })
      const partial = path + PARTIAL_FILE_SUFFIX
      await downloadVerified(await request(), partial, { algorithm: 'sha1', digest: sha1 }, () => undefined, signal)
      await rename(partial, path)
    }
    const now = new Date()
    await utimes(path, now, now)
    await this.dropOld()
    return path
  }

  /** Archives this PC has whole, each with what is inside. */
  async listBases(): Promise<{ archive: string; index: ExtrasIndex }[]> {
    const bases = new Map<string, { archive: string; index: ExtrasIndex }>()
    for (const name of await this.list()) {
      if (!name.endsWith(INDEX_SUFFIX)) continue
      try {
        const index = await decodeIndex(await readFile(join(this.dir, name)))
        const archive = this.pathOf(index.base, ARCHIVE_SUFFIX)
        if (await pathExists(archive)) bases.set(index.base, { archive, index })
      } catch (error) {
        console.warn('Lista de configurações guardada ilegível', name, error)
      }
    }
    return [...bases.values()]
  }

  private pathOf(sha1: string, suffix: string): string {
    return join(this.dir, sha1.toLowerCase() + suffix)
  }

  private async list(): Promise<string[]> {
    try {
      return await readdir(this.dir)
    } catch (error) {
      if (isMissingFileError(error)) return []
      throw error
    }
  }

  private async dropOld(): Promise<void> {
    const names = (await this.list()).filter((name) => name.endsWith(ARCHIVE_SUFFIX) || name.endsWith(INDEX_SUFFIX))
    const files = await Promise.all(names.map(async (name) => {
      const path = join(this.dir, name)
      const { size, mtimeMs } = await stat(path)
      return { path, size, usedAt: mtimeMs }
    }))
    let bytes = 0
    for (const [index, { path, size }] of files.sort((one, other) => other.usedAt - one.usedAt).entries()) {
      bytes += size
      if (index >= ALWAYS_KEPT && bytes > MAX_BYTES) await rm(path, { force: true })
    }
  }
}
