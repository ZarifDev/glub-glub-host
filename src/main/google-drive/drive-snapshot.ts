import type { SnapshotAuthor, StoredBlob, StoredPatch } from '../group-storage/group-storage'
import { isSafeRelativePath } from '../storage/safe-path'

const INVALID_SNAPSHOT_MESSAGE = 'Lista de arquivos do mundo inválida'

/** The whole list of files of one version, written once and never changed. */
export interface DriveSnapshot {
  author: SnapshotAuthor
  message: string
  /** The version it replaced, whose files are kept a little longer. */
  parent?: string
  blobs: Map<string, StoredBlob>
}

export const encodeSnapshot = ({ blobs, ...rest }: DriveSnapshot): Buffer => Buffer.from(JSON.stringify({ ...rest, files: Object.fromEntries(blobs) }))

/** Every file of the folder one stored file needs. */
export const fileIdsOf = ({ fileId, patches = [] }: StoredBlob): string[] => [...(fileId === undefined ? [] : [fileId]), ...patches.map((patch) => patch.fileId)]

const isPatch = (patch: StoredPatch): boolean => typeof patch?.from === 'string' && typeof patch.fileId === 'string' && Number.isSafeInteger(patch.size)
const isStoredBlob = ({ sha, fileId, size, part, patches }: StoredBlob): boolean =>
  typeof sha === 'string' && typeof fileId === 'string' && Number.isSafeInteger(size) &&
  (part === undefined || (Number.isSafeInteger(part?.offset) && Number.isSafeInteger(part.length))) &&
  (patches === undefined || (Array.isArray(patches) && patches.every(isPatch)))

/** Written by another member's app and used to pick paths on this PC, so nothing in it is taken on trust. */
export function decodeSnapshot(content: Buffer): DriveSnapshot {
  const { author, message, parent, files } = JSON.parse(content.toString('utf8')) as Omit<DriveSnapshot, 'blobs'> & { files?: Record<string, StoredBlob> }
  const blobs = new Map(Object.entries(files ?? {}))
  const isValid = files && author && [...blobs].every(([path, blob]) => isSafeRelativePath(path) && Boolean(blob) && isStoredBlob(blob))
  if (!isValid) throw new Error(INVALID_SNAPSHOT_MESSAGE)
  return { author, message, parent, blobs }
}
