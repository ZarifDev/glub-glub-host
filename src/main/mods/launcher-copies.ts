import { cp, readdir, rename, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModFile, ModPack } from '../../shared/contract'
import { isMissingFileError, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { jarEntryReader, readMetadata, type ReadJarEntry } from './server-mods'

// How much of the pack a folder must already hold to be taken for a copy of it.
const SAME_PACK_SHARE = 0.8
const PLACED_RECORD = 'glub-glub-copied.json'
// Launchers ignore a jar with this ending, and the player can give it its name back.
const DISABLED_SUFFIX = '.disabled'
// Other mods that do the same job under another id, which the game must not load next to the group's.
const SUBSTITUTES: Record<string, string[]> = { offlineskins: ['offlineskins_reloaded'] }

async function listJars(modsDir: string): Promise<string[]> {
  try {
    return (await readdir(modsDir)).filter((name) => name.toLowerCase().endsWith('.jar'))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

/** The mods folders where the player's own launcher already installed the group's pack. */
export async function findPackCopies(pack: ModPack, modsFolders: string[]): Promise<string[]> {
  const fromPack = new Set(pack.files.filter((file) => !file.isAdded).map((file) => file.name))
  if (fromPack.size === 0) return []
  const copies = []
  for (const folder of modsFolders) {
    const shared = (await listJars(folder)).filter((name) => fromPack.has(name)).length
    if (shared >= fromPack.size * SAME_PACK_SHARE) copies.push(folder)
  }
  return copies
}

/** The folders holding every mod of the pack: a game already open can use one only as it is. */
export async function findWholeCopies(pack: ModPack, modsFolders: string[]): Promise<string[]> {
  if (pack.files.length === 0) return []
  const copies = []
  for (const folder of modsFolders) {
    const jars = new Set(await listJars(folder))
    if (pack.files.every((file) => jars.has(file.name))) copies.push(folder)
  }
  return copies
}

async function isSameSize(path: string, file: ModFile): Promise<boolean> {
  try {
    return (await stat(path)).size === file.size
  } catch (error) {
    if (isMissingFileError(error)) return false
    throw error
  }
}

/** Jars outside the group's list that would do twice what these of the group do. */
async function findClashes(extras: string[], kept: ModFile[], sourceDir: string, modsDir: string, readerFor: (dir: string) => ReadJarEntry): Promise<string[]> {
  const readSource = readerFor(sourceDir)
  const readTarget = readerFor(modsDir)
  const takenIds = new Set<string>()
  for (const file of kept) {
    for (const id of (await readMetadata(file.name, readSource)).provides) {
      for (const taken of [id, ...(SUBSTITUTES[id] ?? [])]) takenIds.add(taken)
    }
  }
  const clashes = []
  for (const name of extras) if ((await readMetadata(name, readTarget)).provides.some((id) => takenIds.has(id))) clashes.push(name)
  return clashes
}

/**
 * Brings the player's own copy of the pack up to the group's list. Nothing is deleted: an older version, or a
 * mod the group dropped after this app put it there, is only switched off. Answers whether anything changed.
 */
export async function syncPackCopy(pack: ModPack, sourceDir: string, modsDir: string, readerFor = jarEntryReader): Promise<boolean> {
  const recordPath = join(dirname(modsDir), PLACED_RECORD)
  const placed = (await readOwnJson<string[]>(recordPath)) ?? []
  const wanted = new Set(pack.files.map((file) => file.name))
  const incoming = []
  for (const file of pack.files) if (!(await isSameSize(join(modsDir, file.name), file))) incoming.push(file)
  const jars = await listJars(modsDir)
  const extras = jars.filter((name) => !wanted.has(name))
  const dropped = extras.filter((name) => placed.includes(name))
  // The added mods are looked at every time: the player may have put a second one beside them by hand.
  const checked = [...new Set([...incoming, ...pack.files.filter((file) => file.isAdded)])]
  const clashes = extras.length > 0 && checked.length > 0 ? await findClashes(extras, checked, sourceDir, modsDir, readerFor) : []
  const leaving = [...new Set([...dropped, ...clashes])]
  if (leaving.length === 0 && incoming.length === 0) return false
  // Out before in: a game holding a jar open stops here, never with two versions side by side.
  for (const name of leaving) await rename(join(modsDir, name), join(modsDir, name + DISABLED_SUFFIX))
  // Written first, so a copy cut short still knows which jars are its own.
  await writeJsonAtomic(recordPath, [...new Set([...placed, ...incoming.map((file) => file.name)])].filter((name) => wanted.has(name)))
  for (const file of incoming) await cp(join(sourceDir, file.name), join(modsDir, file.name))
  return true
}
