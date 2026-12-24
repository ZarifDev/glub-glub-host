import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { ModFile, ModLoader, ModPack, PcMod } from '../../shared/contract'
import { MOD_LOADERS } from '../../shared/mod-loaders'
import { hashFile } from '../setup/download-file'
import { isMissingFileError } from '../storage/stored-file'
import { listLauncherModFolders } from './local-mod-finder'
import { readModOffer } from './mod-jar'
import { isInVersionRange } from './version-range'

// A jar is opened once while the app runs; asking ahead of the screen is what makes the list ready when it opens.
const readings = new Map<string, Promise<PcMod | undefined>>()

async function readOnce(path: string, loaders: ModLoader[], minecraftVersion: string): Promise<PcMod | undefined> {
  const { size, mtimeMs } = await stat(path)
  const key = [path, size, mtimeMs, loaders, minecraftVersion].join('|')
  const reading = readings.get(key) ?? readPlayable(path, loaders, minecraftVersion)
  readings.set(key, reading)
  return reading
}

async function entriesOf(folder: string) {
  try {
    return await readdir(folder, { withFileTypes: true })
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

/** The launchers' folders, and Downloads with its subfolders, where a mod lands. */
async function listModFolders(): Promise<string[]> {
  const downloads = join(homedir(), 'Downloads')
  const inside = (await entriesOf(downloads)).filter((entry) => entry.isDirectory()).map((entry) => join(downloads, entry.name))
  return [...(await listLauncherModFolders()), downloads, ...inside]
}

/** Undefined for whatever this group cannot run: another loader, another Minecraft, or not a mod at all. */
async function readPlayable(path: string, loaders: ModLoader[], minecraftVersion: string): Promise<PcMod | undefined> {
  try {
    for (const loader of loaders) {
      const offer = await readModOffer(path, loader)
      if (!offer) continue
      const { minecraftRange, title } = offer
      if (minecraftRange && !isInVersionRange(minecraftVersion, minecraftRange)) return undefined
      return { path, fileName: basename(path), name: title ?? basename(path, '.jar') }
    }
  } catch (error) {
    // A broken jar is left out instead of hiding every other one.
    console.warn('Mod do PC não lido', path, error)
  }
  return undefined
}

/** Another launcher names the pack's own jars differently, so the content tells them too. */
async function isPackFile(path: string, files: ModFile[]): Promise<boolean> {
  const { size } = await stat(path)
  const sameSize = files.filter((file) => file.size === size)
  if (sameSize.length === 0) return false
  const sha1 = await hashFile(path, 'sha1')
  return sameSize.some((file) => file.sha1 === sha1)
}

/** Mods on this PC the group could add: the pack's own files are left out. */
export async function listPcMods(pack: ModPack | undefined, minecraftVersion: string, folders?: string[]): Promise<PcMod[]> {
  const packFiles = pack?.files.filter((file) => !file.isAdded) ?? []
  const packed = new Set(packFiles.map((file) => file.name))
  const paths = new Map<string, string>()
  for (const folder of folders ?? (await listModFolders())) {
    for (const entry of await entriesOf(folder)) {
      const isNewJar = entry.isFile() && entry.name.toLowerCase().endsWith('.jar') && !packed.has(entry.name) && !paths.has(entry.name)
      if (isNewJar) paths.set(entry.name, join(folder, entry.name))
    }
  }
  const found = new Map<string, PcMod>()
  const loaders = pack ? [pack.loader] : MOD_LOADERS
  // One at a time on purpose: this runs ahead of the screen and must not weigh on the PC.
  for (const path of paths.values()) {
    if (await isPackFile(path, packFiles)) continue
    const mod = await readOnce(path, loaders, minecraftVersion)
    if (mod) found.set(mod.name, mod)
  }
  return [...found.values()].sort((first, second) => first.name.localeCompare(second.name))
}
