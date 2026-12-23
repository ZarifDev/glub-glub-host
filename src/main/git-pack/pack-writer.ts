import { createHash } from 'node:crypto'
import { compress } from './compress'
import { encodeSize } from './sector-delta'

const PACK_SIGNATURE = Buffer.from('PACK')
const PACK_VERSION = 2
const OBJECT_TYPES = { commit: 1, tree: 2, blob: 3, delta: 7 } as const

export type PackObject = { type: 'commit' | 'tree' | 'blob'; content: Buffer } | { type: 'delta'; baseSha: string; content: Buffer }

function encodeNumber(value: number): Buffer {
  const bytes = Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT)
  bytes.writeUInt32BE(value)
  return bytes
}

function encodeObjectHeader(type: number, size: number): Buffer {
  const low = size % 0x10
  const rest = Math.floor(size / 0x10)
  const first = (type << 4) | low
  return rest === 0 ? Buffer.from([first]) : Buffer.concat([Buffer.from([first | 0x80]), encodeSize(rest)])
}

/** The bytes git itself would send, one object at a time, so a large world never sits whole in memory. */
export async function* writePack(objects: AsyncIterable<PackObject> | Iterable<PackObject>, count: number): AsyncGenerator<Buffer> {
  const checksum = createHash('sha1')
  const signed = (bytes: Buffer): Buffer => {
    checksum.update(bytes)
    return bytes
  }
  yield signed(Buffer.concat([PACK_SIGNATURE, encodeNumber(PACK_VERSION), encodeNumber(count)]))
  for await (const object of objects) {
    const reference = object.type === 'delta' ? [Buffer.from(object.baseSha, 'hex')] : []
    yield signed(Buffer.concat([encodeObjectHeader(OBJECT_TYPES[object.type], object.content.length), ...reference, await compress(object.content)]))
  }
  yield checksum.digest()
}
