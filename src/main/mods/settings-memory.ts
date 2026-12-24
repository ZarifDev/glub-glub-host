import { join } from 'node:path'
import { readOwnJson, writeJsonAtomic } from '../storage/stored-file'

export const SHARED_MARK = 'glub-glub-settings.json'

/** Size and date, which is what tells that a file was written. */
type FileState = [size: number, changedAt: number]
interface FileStats {
  size: number
  mtimeMs: number
}

interface Remembered {
  /** Of when all the folders were last alike. */
  stamp: string
  files: Record<string, FileState>
}

/**
 * How the settings were when every folder last had the same. A game keeps thousands of files and changes a few, so
 * with this only those few are looked for in the other folders.
 */
export class SettingsMemory {
  private readonly current: string[]
  private readonly left: string[]
  private readonly learned: Record<string, FileState> = {}

  private constructor(private readonly path: string, stamp: string, private readonly remembered: Remembered | undefined) {
    this.current = stamp.split('\n')
    this.left = remembered?.stamp.split('\n') ?? []
  }

  /** `stamp` is the one of now, as readSettingsStamp makes it. */
  static async load(path: string, stamp: string): Promise<SettingsMemory> {
    return new SettingsMemory(path, stamp, await readOwnJson<Remembered>(path))
  }

  /** Not played since, with the same pack, and not touched by another group's settings. */
  async isAsLeft(gameDir: string): Promise<boolean> {
    if (this.left[0] !== this.current[0]) return false
    const own = `${gameDir.toLowerCase()}|`
    const line = this.current.find((candidate) => candidate.startsWith(own))
    return line !== undefined && this.left.includes(line) && (await readOwnJson<string | true>(join(gameDir, SHARED_MARK))) === this.remembered?.stamp
  }

  isNews(file: string, { size, mtimeMs }: FileStats): boolean {
    const known = this.remembered?.files[file]
    return known?.[0] !== size || known[1] !== mtimeMs
  }

  /** Before they go anywhere: stopped halfway, some folders have them and some do not, whichever is played next. */
  async forget(files: string[]): Promise<void> {
    if (!this.remembered) return
    const known = files.filter((file) => this.remembered!.files[file])
    for (const file of known) delete this.remembered.files[file]
    if (known.length > 0) await writeJsonAtomic(this.path, this.remembered)
  }

  learn(file: string, { size, mtimeMs }: FileStats): void {
    this.learned[file] = [size, mtimeMs]
  }

  /** Every folder has them now. */
  save(): Promise<void> {
    return writeJsonAtomic(this.path, { stamp: this.current.join('\n'), files: this.learned })
  }
}
