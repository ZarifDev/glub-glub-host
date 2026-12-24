import { open, type FileHandle } from 'node:fs/promises'
import { promisify } from 'node:util'
import { inflateRaw } from 'node:zlib'
import { isMissingFileError } from '../storage/stored-file'

const inflate = promisify(inflateRaw)

// Sizes and signatures of the zip format.
const END_RECORD_SIGNATURE = 0x06054b50
const END_RECORD_SIZE = 22
const MAX_COMMENT_SIZE = 0xffff
const DIRECTORY_HEADER_SIZE = 46
const LOCAL_HEADER_SIZE = 30
/** A field holding this continues in the zip64 records, which are not read here. */
const ZIP64_OFFSET = 0xffffffff
const STORED = 0
const DEFLATED = 8

/** A zip read in pieces, on the disk or far away. */
export interface ZipSource {
  size: number
  read(position: number, length: number): Promise<Buffer>
}

export interface ZipEntry {
  method: number
  offset: number
  compressedSize: number
}

async function fileSource(file: FileHandle): Promise<ZipSource> {
  return {
    size: (await file.stat()).size,
    async read(position, length) {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, position)
      return buffer.subarray(0, bytesRead)
    }
  }
}

async function readDirectory(source: ZipSource): Promise<Buffer | undefined> {
  const tailSize = Math.min(source.size, END_RECORD_SIZE + MAX_COMMENT_SIZE)
  const tail = await source.read(source.size - tailSize, tailSize)
  for (let at = tail.length - END_RECORD_SIZE; at >= 0; at--) {
    if (tail.readUInt32LE(at) !== END_RECORD_SIGNATURE) continue
    const offset = tail.readUInt32LE(at + 16)
    return offset === ZIP64_OFFSET ? undefined : source.read(offset, tail.readUInt32LE(at + 12))
  }
  return undefined
}

/** What the zip holds, by name. Undefined when this reader cannot tell. */
export async function listZipEntries(source: ZipSource): Promise<Map<string, ZipEntry> | undefined> {
  const directory = await readDirectory(source)
  if (!directory) return undefined
  const entries = new Map<string, ZipEntry>()
  let header = 0
  while (header + DIRECTORY_HEADER_SIZE <= directory.length) {
    const nameEnd = header + DIRECTORY_HEADER_SIZE + directory.readUInt16LE(header + 28)
    entries.set(directory.toString('utf8', header + DIRECTORY_HEADER_SIZE, nameEnd), {
      method: directory.readUInt16LE(header + 10),
      offset: directory.readUInt32LE(header + 42),
      compressedSize: directory.readUInt32LE(header + 20)
    })
    header = nameEnd + directory.readUInt16LE(header + 30) + directory.readUInt16LE(header + 32)
  }
  return entries
}

export async function readZipData(source: ZipSource, { method, offset, compressedSize }: ZipEntry): Promise<Buffer | undefined> {
  if ((method !== STORED && method !== DEFLATED) || offset === ZIP64_OFFSET) return undefined
  const local = await source.read(offset, LOCAL_HEADER_SIZE)
  const start = offset + LOCAL_HEADER_SIZE + local.readUInt16LE(26) + local.readUInt16LE(28)
  const data = compressedSize === 0 ? Buffer.alloc(0) : await source.read(start, compressedSize)
  return method === STORED ? data : inflate(data)
}

async function withFile<T>(path: string, use: (source: ZipSource) => Promise<T>): Promise<T> {
  const file = await open(path)
  try {
    return await use(await fileSource(file))
  } finally {
    await file.close()
  }
}

export const listFileEntries = (path: string): Promise<Map<string, ZipEntry> | undefined> => withFile(path, listZipEntries)

/**
 * One file's text out of a zip, read in this process: opening hundreds of mods costs no program per mod.
 * Empty when the zip lacks it, undefined when this reader cannot tell.
 */
export function readZipEntry(path: string, entry: string): Promise<string | undefined> {
  return withFile(path, async (source) => {
    const entries = await listZipEntries(source)
    if (!entries) return undefined
    const found = entries.get(entry)
    return found ? (await readZipData(source, found))?.toString('utf8') : ''
  })
}

/** The directory is the last thing in a zip: one cut short has none. */
export async function isWholeZip(path: string): Promise<boolean> {
  try {
    return (await readZipEntry(path, '')) !== undefined
  } catch (error) {
    if (isMissingFileError(error)) return false
    throw error
  }
}
