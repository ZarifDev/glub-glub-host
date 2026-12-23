import type { ModPack } from '../../shared/contract'

/** Client-side for the whole pack: none of its mods goes to the server, those added one by one aside. */
export function isPackGameOnly({ files }: ModPack): boolean {
  const ofPack = files.filter((file) => !file.isAdded && !file.isClientOnly)
  return ofPack.length > 0 && ofPack.every((file) => file.isGameOnly)
}

export const withPackSide = (pack: ModPack, isGameOnly: boolean): ModPack => ({
  ...pack,
  files: pack.files.map((file) => (file.isAdded ? file : { ...file, isGameOnly }))
})
