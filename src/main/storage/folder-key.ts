import { resolve } from 'node:path'

/** The same folder gives the same key: Windows paths come in any casing. */
export const folderKey = (dir: string): string => resolve(dir).toLowerCase()
