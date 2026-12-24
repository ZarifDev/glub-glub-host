import type { DriveFile } from './drive-files'

export const BLOB_NAME = 'arquivo'
export const SNAPSHOT_NAME = 'versao'
/** Given to a copy of the world that was dropped, by whoever dropped it. */
export const RETIRED_NAME = 'descartado'
// Longer than any upload in progress, whose files belong to no version yet.
const MIN_UNUSED_AGE_MS = 24 * 60 * 60_000
const DISPOSABLE_NAMES = new Set([BLOB_NAME, SNAPSHOT_NAME, RETIRED_NAME])

/** Never a register, nor anything the person put in the folder. */
export const isDisposable = (name: string): boolean => DISPOSABLE_NAMES.has(name)

/** A file without a date is kept: not knowing its age is no reason to drop it. */
export const findUnusedFiles = (files: DriveFile[], kept: Set<string>, now: Date): DriveFile[] =>
  files.filter(({ id, name, createdTime }) => isDisposable(name) && !kept.has(id) && now.getTime() - Date.parse(createdTime ?? '') > MIN_UNUSED_AGE_MS)
