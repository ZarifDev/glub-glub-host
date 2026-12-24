import type { ModDownload, ModPack } from '../../shared/contract'

export const ARCHIVE_SUFFIX = '.zip'
export const INDEX_SUFFIX = '.json.gz'

/** What a pack brings besides its mods, and how each is named where it is kept. */
const EXTRAS_SUFFIXES = { extras: ARCHIVE_SUFFIX, extrasIndex: INDEX_SUFFIX, extrasPatch: ARCHIVE_SUFFIX } as const

export type ExtrasField = keyof typeof EXTRAS_SUFFIXES
export type PackExtras = Pick<ModPack, ExtrasField>

const FIELDS = Object.keys(EXTRAS_SUFFIXES) as ExtrasField[]

export const suffixOf = (field: ExtrasField): string => EXTRAS_SUFFIXES[field]

export const extrasDownloads = (pack: PackExtras): ModDownload[] => FIELDS.flatMap((field) => pack[field] ?? [])

/** Tells one state of the settings from another. The older versions of the app only know the archive. */
export const extrasVersion = (pack: PackExtras): string | undefined => pack.extrasIndex?.sha1 ?? pack.extras?.sha1

/** The same pack with each of them kept somewhere else. */
export async function moveExtras(pack: PackExtras, move: (download: ModDownload, suffix: string) => Promise<ModDownload>): Promise<PackExtras> {
  const moved: PackExtras = {}
  for (const field of FIELDS) {
    const download = pack[field]
    if (download) moved[field] = await move(download, suffixOf(field))
  }
  return moved
}
