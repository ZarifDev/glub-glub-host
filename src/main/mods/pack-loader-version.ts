import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModLoader } from '../../shared/contract'
import { pathExists, readJsonIfExists } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'
import { jarEntryReader, METADATA_ENTRIES } from './server-mods'

// Prism and MultiMC record what an instance runs on, next to its game folder.
const INSTANCE_FILE = 'mmc-pack.json'
const COMPONENT_IDS: Record<ModLoader, string> = { forge: 'net.minecraftforge', fabric: 'net.fabricmc.fabric-loader' }

const UNKNOWN_LOADER_MESSAGE = 'Pasta sem mods de Forge ou Fabric'

/** What the launcher recorded, else what the first mod that says so was made for. */
export async function detectPackLoader(gameDir: string): Promise<ModLoader> {
  const loaders = Object.keys(COMPONENT_IDS) as ModLoader[]
  for (const loader of loaders) {
    if (await readPackLoaderVersion(gameDir, loader)) return loader
  }
  const modsDir = join(gameDir, MODS_FOLDER)
  const jars = (await pathExists(modsDir)) ? (await readdir(modsDir)).filter((name) => name.toLowerCase().endsWith('.jar')) : []
  const read = jarEntryReader(modsDir)
  for (const jar of jars) {
    for (const loader of loaders) {
      if (await read(jar, METADATA_ENTRIES[loader])) return loader
    }
  }
  throw new Error(UNKNOWN_LOADER_MESSAGE)
}

/** The loader version the modpack was made for, when its folder says so. */
export async function readPackLoaderVersion(gameDir: string, loader: ModLoader): Promise<string | undefined> {
  const instance = await readJsonIfExists<{ components?: { uid: string; version?: string }[] }>(join(dirname(gameDir), INSTANCE_FILE))
  return instance?.components?.find((component) => component.uid === COMPONENT_IDS[loader])?.version
}
