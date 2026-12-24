import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { ModPack, WorldRepo } from '../../shared/contract'
import { LOADER_COMPONENTS } from './loader-components'
import { moveFolder } from '../world/move-folder'
import { pathExists, readFileIfExists, writeFileAtomic, writeJsonAtomic, readOwnJson } from '../storage/stored-file'

/** Inside the PC's application data. */
export const PRISM_DATA_FOLDER = 'PrismLauncher'
const PRISM_SETTINGS_FILE = 'prismlauncher.cfg'
const DEFAULT_INSTANCES_FOLDER = 'instances'
export const INSTANCE_SETTINGS_FILE = 'instance.cfg'
const INSTANCE_VERSIONS_FILE = 'mmc-pack.json'
const INSTANCE_GAME_FOLDER = 'minecraft'
const INSTANCES_FOLDER_LINE = /^InstanceDir=(.+?)\r?$/m

const LOADER_UIDS = new Set(Object.values(LOADER_COMPONENTS))

interface InstanceVersions {
  components?: { uid: string; version?: string }[]
}

export interface PrismInstance {
  /** Folder name, the same every time, so the instance is updated instead of repeated. */
  id: string
  name: string
  minecraftVersion: string
  /** None for the game as it comes. */
  pack?: ModPack
  memoryMb: number
}

/** Also the group's key in the official launcher. */
export const prismInstanceId = ({ owner, name }: WorldRepo): string => `glub-glub-${owner}-${name}`.toLowerCase()

async function instanceGameDir(folder: string): Promise<string> {
  const standard = join(folder, INSTANCE_GAME_FOLDER)
  const hidden = join(folder, '.minecraft')
  return !(await pathExists(standard)) && (await pathExists(hidden)) ? hidden : standard
}

/** The group's game folder in Prism, only once the instance exists. */
export async function findPrismGameDir(prismDir: string, repo: WorldRepo): Promise<string | undefined> {
  const instances = await findInstancesFolder(prismDir)
  const gameDir = instances && await instanceGameDir(join(instances, prismInstanceId(repo)))
  return gameDir && (await pathExists(gameDir)) ? gameDir : undefined
}

/** The whole instance, and not only its game folder. */
export async function findPrismInstanceFolder(prismDir: string, repo: WorldRepo): Promise<string | undefined> {
  const instances = await findInstancesFolder(prismDir)
  return instances && join(instances, prismInstanceId(repo))
}

export async function findInstancesFolder(prismDir: string): Promise<string | undefined> {
  const settings = await readFileIfExists(join(prismDir, PRISM_SETTINGS_FILE))
  if (!settings) return undefined
  return resolve(prismDir, INSTANCES_FOLDER_LINE.exec(settings.toString('utf8'))?.[1] ?? DEFAULT_INSTANCES_FOLDER)
}

/** A renamed server takes its instance along, under the new name, instead of leaving the old one behind. */
export async function renamePrismInstance(prismDir: string, from: WorldRepo, to: WorldRepo): Promise<void> {
  const instances = await findInstancesFolder(prismDir)
  if (!instances) return
  const source = join(instances, prismInstanceId(from))
  const target = join(instances, prismInstanceId(to))
  if (!(await pathExists(source))) return
  if (source !== target) await moveFolder(source, target)
  const settingsPath = join(target, INSTANCE_SETTINGS_FILE)
  const settings = await readFileIfExists(settingsPath)
  if (settings) await writeFileAtomic(settingsPath, Buffer.from(settings.toString('utf8').replace(/^name=[^\r\n]*/m, () => `name=${to.name}`)))
}

/** Creates or updates the group's instance and returns its game folder. Undefined without Prism on this PC. */
export async function savePrismInstance(prismDir: string, instance: PrismInstance): Promise<string | undefined> {
  const instances = await findInstancesFolder(prismDir)
  if (!instances) return undefined
  const folder = join(instances, instance.id)
  const gameDir = await instanceGameDir(folder)
  await mkdir(gameDir, { recursive: true })
  const { name, minecraftVersion, pack, memoryMb } = instance
  const versionsPath = join(folder, INSTANCE_VERSIONS_FILE)
  const components = [
    { uid: 'net.minecraft', version: minecraftVersion, important: true },
    ...(pack ? [{ uid: LOADER_COMPONENTS[pack.loader], version: pack.loaderVersion }] : [])
  ]
  const saved = (await readOwnJson<InstanceVersions>(versionsPath))?.components ?? []
  // Prism adds its own entries to this file, so it is only rewritten when the game or the loader changes.
  const hasOldLoader = saved.some(({ uid }) => LOADER_UIDS.has(uid) && !components.some((component) => component.uid === uid))
  const isCurrent = !hasOldLoader && components.every(({ uid, version }) => saved.some((entry) => entry.uid === uid && entry.version === version))
  if (!isCurrent) await writeJsonAtomic(versionsPath, { formatVersion: 1, components })
  // Name, memory and the rest are the player's to tune once the instance exists.
  const settingsPath = join(folder, INSTANCE_SETTINGS_FILE)
  if (!(await pathExists(settingsPath))) {
    const lines = ['[General]', 'ConfigVersion=1.2', 'InstanceType=OneSix', `name=${name}`, 'OverrideMemory=true', `MaxMemAlloc=${memoryMb}`]
    await writeFileAtomic(settingsPath, Buffer.from(`${lines.join('\n')}\n`))
  }
  return gameDir
}
