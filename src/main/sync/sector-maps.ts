import { createHash } from 'node:crypto'
import { mapSectors, SECTOR_BYTES, type SectorMap } from '../git-pack/sector-delta'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'

const REGION_SUFFIX = '.mca'
const SHA_BYTES = 20
const NUMBER_BYTES = 4
const DAMAGED_MESSAGE = 'Mapa das regiões estragado'
const RECORD_HEADER_BYTES = SHA_BYTES + 2 * NUMBER_BYTES

const checksumOf = (records: Buffer): Buffer => createHash('sha1').update(records).digest()

/**
 * What each region sent or received was made of, by its git sha. It is what lets the next upload tell only the
 * difference without keeping a second copy of the world; losing it only means sending those files whole once.
 */
export class SectorMaps {
  private hasChanged = false

  constructor(private readonly maps = new Map<string, SectorMap>()) {}

  static async load(path: string): Promise<SectorMaps> {
    const maps = new Map<string, SectorMap>()
    try {
      const stored = await readFileIfExists(path)
      if (!stored) return new SectorMaps()
      const content = stored.subarray(SHA_BYTES)
      // A damaged one would describe a difference that is not there, and spoil the file for everyone.
      if (!checksumOf(content).equals(stored.subarray(0, SHA_BYTES))) throw new Error(DAMAGED_MESSAGE)
      for (let at = 0; at < content.length; ) {
        const sha = content.toString('hex', at, at + SHA_BYTES)
        const size = content.readUInt32BE(at + SHA_BYTES)
        const start = at + RECORD_HEADER_BYTES
        const end = start + content.readUInt32BE(at + SHA_BYTES + NUMBER_BYTES)
        maps.set(sha, { size, fingerprints: content.subarray(start, end) })
        at = end
      }
    } catch (error) {
      console.warn('Mapa das regiões ilegível, recomeçando', error)
    }
    return new SectorMaps(maps)
  }

  get(sha: string): SectorMap | undefined {
    return this.maps.get(sha)
  }

  learn(path: string, sha: string, content: Buffer): void {
    if (!path.endsWith(REGION_SUFFIX) || content.length < SECTOR_BYTES || this.maps.has(sha)) return
    this.maps.set(sha, mapSectors(content))
    this.hasChanged = true
  }

  /** Only the version in sync matters: the next upload is compared to it. */
  async save(path: string, shasInSync: Iterable<string>): Promise<void> {
    if (!this.hasChanged) return
    const kept = new Set(shasInSync)
    const records: Buffer[] = []
    for (const [sha, { size, fingerprints }] of this.maps) {
      if (!kept.has(sha)) {
        this.maps.delete(sha)
        continue
      }
      const numbers = Buffer.alloc(2 * NUMBER_BYTES)
      numbers.writeUInt32BE(size)
      numbers.writeUInt32BE(fingerprints.length, NUMBER_BYTES)
      records.push(Buffer.from(sha, 'hex'), numbers, fingerprints)
    }
    const content = Buffer.concat(records)
    await writeFileAtomic(path, Buffer.concat([checksumOf(content), content]))
    this.hasChanged = false
  }
}
