import type { SnapshotAuthor, StoredBlob } from '../group-storage/group-storage'

const INVALID_SNAPSHOT_MESSAGE = 'Lista de arquivos do mundo inválida'

/** The whole list of files of one version, written once and never changed. */
export interface DriveSnapshot {
  author: SnapshotAuthor
  message: string
  /** The version it replaced, whose files are kept a little longer. */
  parent?: string
  blobs: Map<string, StoredBlob>
}

const isSafePath = (path: string): boolean => !/[\\:\x00-\x1f]/.test(path) && path.split('/').every((part) => part !== '' && !/^[. ]+$/.test(part))

export const encodeSnapshot = ({ blobs, ...rest }: DriveSnapshot): Buffer => Buffer.from(JSON.stringify({ ...rest, files: Object.fromEntries(blobs) }))

/** Written by another member's app and used to pick paths on this PC, so nothing in it is taken on trust. */
export function decodeSnapshot(content: Buffer): DriveSnapshot {
  const { author, message, parent, files } = JSON.parse(content.toString('utf8')) as Omit<DriveSnapshot, 'blobs'> & { files?: Record<string, StoredBlob> }
  const blobs = new Map(Object.entries(files ?? {}))
  const isValid = files && author && [...blobs].every(([path, blob]) => isSafePath(path) && typeof blob?.sha === 'string' && typeof blob.fileId === 'string' && Number.isSafeInteger(blob.size))
  if (!isValid) throw new Error(INVALID_SNAPSHOT_MESSAGE)
  return { author, message, parent, blobs }
}
