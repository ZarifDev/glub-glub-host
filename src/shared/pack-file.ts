const ARCHIVE_NAME = /\.(zip|mrpack)$/i
const MOD_FILE_NAME = /\.(jar|zip|mrpack)$/i

/** A whole modpack in one file, whatever site or launcher made it. */
export const isPackArchive = (path: string): boolean => ARCHIVE_NAME.test(path)

export const isModJar = (path: string): boolean => /\.jar$/i.test(path)

export const withoutModSuffix = (name: string): string => name.replace(MOD_FILE_NAME, '')
