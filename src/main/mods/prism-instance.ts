import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { ModPack } from '../../shared/contract'
import { pathExists, readFileIfExists, readJsonIfExists, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'

const PRISM_SETTINGS_FILE = 'prismlauncher.cfg'
const DEFAULT_INSTANCES_FOLDER = 'instances'
const INSTANCE_SETTINGS_FILE = 'instance.cfg'
const INSTANCE_VERSIONS_FILE = 'mmc-pack.json'
const INSTANCE_GAME_FOLDER = 'minecraft'
const INSTANCES_FOLDER_LINE = /^InstanceDir=(.+?)\r?$/m
const LOADER_COMPONENTS: Record<ModPack['loader'], string> = {
  forge: 'net.minecraftforge',
  fabric: 'net.fabricmc.fabric-loader'
}

interface InstanceVersions {
  components?: { uid: string; version?: string }[]
}

export interface PrismInstance {
  /** Folder name, the same every time, so the instance is updated instead of repeated. */
  id: string
  name: string
  minecraftVersion: string
  pack: ModPack
  memoryMb: number
}

/** Creates or updates the group's instance and returns its game folder. Undefined without Prism on this PC. */
export async function savePrismInstance(prismDir: string, instance: PrismInstance): Promise<string | undefined> {
  const settings = await readFileIfExists(join(prismDir, PRISM_SETTINGS_FILE))
  if (!settings) return undefined
  const instancesFolder = INSTANCES_FOLDER_LINE.exec(settings.toString('utf8'))?.[1] ?? DEFAULT_INSTANCES_FOLDER
  const folder = join(resolve(prismDir, instancesFolder), instance.id)
  const gameDir = join(folder, INSTANCE_GAME_FOLDER)
  await mkdir(gameDir, { recursive: true })
  const { name, minecraftVersion, pack, memoryMb } = instance
  const versionsPath = join(folder, INSTANCE_VERSIONS_FILE)
  const components = [
    { uid: 'net.minecraft', version: minecraftVersion, important: true },
    { uid: LOADER_COMPONENTS[pack.loader], version: pack.loaderVersion }
  ]
  const saved = (await readJsonIfExists<InstanceVersions>(versionsPath))?.components ?? []
  // Prism adds its own entries to this file, so it is only rewritten when the game or the loader changes.
  const isCurrent = components.every(({ uid, version }) => saved.some((entry) => entry.uid === uid && entry.version === version))
  if (!isCurrent) await writeJsonAtomic(versionsPath, { formatVersion: 1, components })
  // Name, memory and the rest are the player's to tune once the instance exists.
  const settingsPath = join(folder, INSTANCE_SETTINGS_FILE)
  if (!(await pathExists(settingsPath))) {
    const lines = ['[General]', 'ConfigVersion=1.2', 'InstanceType=OneSix', `name=${name}`, 'OverrideMemory=true', `MaxMemAlloc=${memoryMb}`]
    await writeFileAtomic(settingsPath, Buffer.from(`${lines.join('\n')}\n`))
  }
  return gameDir
}
