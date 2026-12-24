import { readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModFile, ModPack } from '../../shared/contract'
import { copyFileAtomic, isMissingFileError, startsZeroed, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { areSameMod, type KnownClasses } from './mod-likeness'
import { jarEntryReader, readMetadata, type ReadJarEntry } from './server-mods'
import { hashFile } from '../setup/download-file'
import { MODS_CHANGED_FILE } from './pack-folders'

// How much of the pack a folder must already hold to be taken for a copy of it.
const SAME_PACK_SHARE = 0.8
const PLACED_RECORD = 'glub-glub-copied.json'
// Launchers ignore a jar with this ending, and the player can give it its name back.
const DISABLED_SUFFIX = '.disabled'

/** The jars this app put in a player's copy of the pack, by name: they are the group's, not the folder's own. */
export const readPlacedMods = async (gameDir: string): Promise<Set<string>> =>
  new Set((await readOwnJson<string[]>(join(gameDir, PLACED_RECORD))) ?? [])

async function listJars(modsDir: string): Promise<string[]> {
  try {
    return (await readdir(modsDir)).filter((name) => name.toLowerCase().endsWith('.jar'))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

// Asked again every few seconds while LAN waits, so each jar is read only when it changes.
const knownDigests = new Map<string, string | undefined>()

async function digestOf(path: string, { size, mtimeMs }: { size: number; mtimeMs: number }): Promise<string | undefined> {
  const key = `${path}|${size}|${mtimeMs}`
  if (!knownDigests.has(key)) knownDigests.set(key, await hashFile(path, 'sha1'))
  return knownDigests.get(key)
}

/**
 * Which jar of the folder is each file of the pack. The content decides when the name does not, since every
 * launcher names what it downloads its own way.
 */
async function findPresent(files: ModFile[], modsDir: string): Promise<Map<ModFile, string>> {
  const jars = await listJars(modsDir)
  const stats = await Promise.all(jars.map(async (name) => ({ name, ...(await stat(join(modsDir, name))) })))
  const present = new Map<ModFile, string>()
  for (const file of files) {
    const sameSize = stats.filter(({ size }) => size === file.size)
    let found = sameSize.find(({ name }) => name === file.name)?.name
    // A power cut leaves the right name and size over nothing but zeros.
    if (found && (await startsZeroed(join(modsDir, found)))) found = undefined
    for (const jar of found ? [] : sameSize) {
      if ((await digestOf(join(modsDir, jar.name), jar)) !== file.sha1) continue
      found = jar.name
      break
    }
    if (found) present.set(file, found)
  }
  return present
}

/** The mods folders where the player's own launcher already installed the group's pack. */
export async function findPackCopies(pack: ModPack, modsFolders: string[]): Promise<string[]> {
  const fromPack = pack.files.filter((file) => !file.isAdded)
  if (fromPack.length === 0) return []
  const copies = []
  for (const folder of modsFolders) {
    // A jar under the group's name counts even when outdated: updating it is the point.
    const names = new Set(await listJars(folder))
    const present = await findPresent(fromPack, folder)
    const shared = fromPack.filter((file) => names.has(file.name) || present.has(file)).length
    if (shared >= fromPack.length * SAME_PACK_SHARE) copies.push(folder)
  }
  return copies
}

/** The folders holding every mod of the pack: a game already open can use one only as it is. */
export async function findWholeCopies(pack: ModPack, modsFolders: string[]): Promise<string[]> {
  if (pack.files.length === 0) return []
  const copies = []
  for (const folder of modsFolders) {
    if ((await findPresent(pack.files, folder)).size === pack.files.length) copies.push(folder)
  }
  return copies
}

/** Under another id the game would load it next to the group's. */
async function isAnotherVersionOfAny(path: string, groupJars: string[], known: KnownClasses): Promise<boolean> {
  for (const jar of groupJars) if (await areSameMod(path, jar, known)) return true
  return false
}

/** Jars outside the group's list that would do twice what these of the group do. */
async function findClashes(extras: string[], kept: ModFile[], sourceDir: string, modsDir: string, readerFor: (dir: string) => ReadJarEntry): Promise<string[]> {
  const readSource = readerFor(sourceDir)
  const readTarget = readerFor(modsDir)
  const takenIds = new Set<string>()
  for (const file of kept) {
    for (const id of (await readMetadata(file.name, readSource)).provides) takenIds.add(id)
  }
  const clashes = []
  const known: KnownClasses = new Map()
  for (const name of extras) {
    const { provides } = await readMetadata(name, readTarget)
    if (provides.some((id) => takenIds.has(id)) || (await isAnotherVersionOfAny(join(modsDir, name), kept.map((file) => join(sourceDir, file.name)), known))) clashes.push(name)
  }
  return clashes
}

/**
 * Brings the player's own copy of the pack up to the group's list. What this app put there and is no longer of the
 * group goes; a jar of the player's that clashes with one of the group is only switched off. Answers whether anything changed.
 */
export async function syncPackCopy(pack: ModPack, sourceDir: string, modsDir: string, readerFor = jarEntryReader): Promise<boolean> {
  const recordPath = join(dirname(modsDir), PLACED_RECORD)
  const placed = (await readOwnJson<string[]>(recordPath)) ?? []
  const wanted = new Set(pack.files.map((file) => file.name))
  const present = await findPresent(pack.files, modsDir)
  const incoming = pack.files.filter((file) => !present.has(file))
  const kept = new Set(present.values())
  const jars = await listJars(modsDir)
  // An outdated jar under a wanted name is written over, not switched off.
  const extras = jars.filter((name) => !kept.has(name) && !wanted.has(name))
  const dropped = extras.filter((name) => placed.includes(name))
  // Looked at every time: a second jar of a mod can arrive by hand or with the launcher's own update.
  const clashes = extras.length > 0 ? await findClashes(extras, pack.files, sourceDir, modsDir, readerFor) : []
  // Under a pack name but not the file the pack has, with the good one elsewhere: a power cut leaves this.
  const comingIn = new Set(incoming.map((file) => file.name))
  const spoiled = jars.filter((name) => wanted.has(name) && !kept.has(name) && !comingIn.has(name))
  const own = new Set([...dropped, ...spoiled])
  const switchedOff = clashes.filter((name) => !own.has(name))
  if (own.size + switchedOff.length === 0 && incoming.length === 0) return false
  // Out before in: a game holding a jar open stops here, never with two versions side by side.
  for (const name of own) await rm(join(modsDir, name), { force: true })
  for (const name of switchedOff) await rename(join(modsDir, name), join(modsDir, name + DISABLED_SUFFIX))
  // Written first, so a copy cut short still knows which jars are its own.
  await writeJsonAtomic(recordPath, [...new Set([...placed, ...incoming.map((file) => file.name)])].filter((name) => wanted.has(name)))
  for (const file of incoming) await copyFileAtomic(join(sourceDir, file.name), join(modsDir, file.name))
  await writeFile(join(dirname(modsDir), MODS_CHANGED_FILE), '')
  return true
}
