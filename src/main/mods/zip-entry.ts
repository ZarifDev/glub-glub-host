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

async function readAt(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, position)
  return buffer.subarray(0, bytesRead)
}

async function readDirectory(file: FileHandle): Promise<Buffer | undefined> {
  const { size } = await file.stat()
  const tailSize = Math.min(size, END_RECORD_SIZE + MAX_COMMENT_SIZE)
  const tail = await readAt(file, size - tailSize, tailSize)
  for (let at = tail.length - END_RECORD_SIZE; at >= 0; at--) {
    if (tail.readUInt32LE(at) !== END_RECORD_SIGNATURE) continue
    const offset = tail.readUInt32LE(at + 16)
    return offset === ZIP64_OFFSET ? undefined : readAt(file, offset, tail.readUInt32LE(at + 12))
  }
  return undefined
}

async function readData(file: FileHandle, directory: Buffer, header: number): Promise<Buffer | undefined> {
  const method = directory.readUInt16LE(header + 10)
  const offset = directory.readUInt32LE(header + 42)
  if ((method !== STORED && method !== DEFLATED) || offset === ZIP64_OFFSET) return undefined
  const local = await readAt(file, offset, LOCAL_HEADER_SIZE)
  const start = offset + LOCAL_HEADER_SIZE + local.readUInt16LE(26) + local.readUInt16LE(28)
  const data = await readAt(file, start, directory.readUInt32LE(header + 20))
  return method === STORED ? data : inflate(data)
}

/**
 * One file's text out of a zip, read in this process: opening hundreds of mods costs no program per mod.
 * Empty when the zip lacks it, undefined when this reader cannot tell.
 */
export async function readZipEntry(path: string, entry: string): Promise<string | undefined> {
  const file = await open(path)
  try {
    const directory = await readDirectory(file)
    if (!directory) return undefined
    let header = 0
    while (header + DIRECTORY_HEADER_SIZE <= directory.length) {
      const nameEnd = header + DIRECTORY_HEADER_SIZE + directory.readUInt16LE(header + 28)
      if (directory.toString('utf8', header + DIRECTORY_HEADER_SIZE, nameEnd) === entry) return (await readData(file, directory, header))?.toString('utf8')
      header = nameEnd + directory.readUInt16LE(header + 30) + directory.readUInt16LE(header + 32)
    }
    return ''
  } finally {
    await file.close()
  }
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
