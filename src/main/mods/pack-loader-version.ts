import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModLoader } from '../../shared/contract'
import { MOD_LOADERS } from '../../shared/mod-loaders'
import { isModJar } from '../../shared/pack-file'
import { pathExists, readJsonIfExists } from '../storage/stored-file'
import { CURSEFORGE_PROFILE_FILE } from './curseforge-instance'
import { LOADER_COMPONENTS } from './loader-components'
import { MODS_FOLDER } from './pack-folders'
import { findMetadata, METADATA_ENTRIES } from './mod-metadata'
import { jarEntryReader } from './server-mods'

// Prism and MultiMC record what an instance runs on, next to its game folder.
export const INSTANCE_FILE = 'mmc-pack.json'

// A mod may come in one jar for several loaders, so one alone does not tell.
const ASKED_MODS = 30
// Before Minecraft 1.13.
const OLD_FORGE_METADATA_ENTRY = 'mcmod.info'

const UNKNOWN_LOADER_MESSAGE = 'Pasta sem mods'

/** Every loader the jar says it is for. Quilt runs what is Fabric's, so such a jar only speaks for Fabric. */
export async function loadersOf(read: (entry: string) => Promise<string>): Promise<ModLoader[]> {
  const loaders: ModLoader[] = []
  for (const loader of MOD_LOADERS) {
    const found = await findMetadata(read, METADATA_ENTRIES[loader].slice(0, 1))
    if (!found) continue
    const isEarlyNeoForge = loader === 'forge' && found.metadata.requires.includes('neoforge')
    loaders.push(isEarlyNeoForge ? 'neoforge' : loader)
  }
  if (loaders.length === 0 && (await read(OLD_FORGE_METADATA_ENTRY))) return ['forge']
  return loaders
}

/** What the launcher recorded, else what most of a few mods were made for. */
export async function detectPackLoader(gameDir: string): Promise<ModLoader> {
  for (const loader of MOD_LOADERS) {
    if (await readPackLoaderVersion(gameDir, loader)) return loader
  }
  const modsDir = join(gameDir, MODS_FOLDER)
  const jars = (await pathExists(modsDir)) ? (await readdir(modsDir)).filter(isModJar) : []
  const read = jarEntryReader(modsDir)
  const votes = new Map<ModLoader, number>()
  let asked = 0
  for (const jar of jars) {
    if (asked === ASKED_MODS) break
    const loaders = await loadersOf((entry) => read(jar, entry))
    if (loaders.length > 0) asked++
    for (const loader of loaders) votes.set(loader, (votes.get(loader) ?? 0) + 1)
  }
  const [winner] = [...votes].sort(([, one], [, other]) => other - one)
  if (!winner) throw new Error(UNKNOWN_LOADER_MESSAGE)
  return winner[0]
}

/** The loader version the modpack was made for, when its folder says so. */
export async function readPackLoaderVersion(gameDir: string, loader: ModLoader): Promise<string | undefined> {
  const instance = await readJsonIfExists<{ components?: { uid: string; version?: string }[] }>(join(dirname(gameDir), INSTANCE_FILE))
  const fromPrism = instance?.components?.find((component) => component.uid === LOADER_COMPONENTS[loader])?.version
  if (fromPrism) return fromPrism
  const profile = await readJsonIfExists<{ baseModLoader?: { name?: string }; gameVersion?: string }>(join(gameDir, CURSEFORGE_PROFILE_FILE))
  // Such as forge-47.4.20, or fabric-0.15.11-1.20.1, with the game's version at the end.
  const [name, version, ...rest] = profile?.baseModLoader?.name?.split('-') ?? []
  if (name !== loader) return undefined
  // The first ones of NeoForge carry the game's version before their own.
  return version === profile?.gameVersion ? rest[0] : version
}
