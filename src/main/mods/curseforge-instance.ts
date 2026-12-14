import { randomUUID } from 'node:crypto'
import { mkdir, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import type { ModPack, WorldRepo } from '../../shared/contract'
import { pathExists, readJsonIfExists, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'
import { moveFolder } from '../world/move-folder'
import { prismInstanceId } from './prism-instance'

// CurseForge's own files. None is documented, so whatever cannot be read leaves CurseForge alone.
const STORAGE_FILE = 'storage.json'
const MINECRAFT_SETTINGS_KEY = 'minecraft-settings'
const INSTANCES_FOLDER = 'Instances'
const INSTANCE_FILE = 'minecraftinstance.json'
const CLIENT_FILE = '.curseclient'
const MINECRAFT_GAME_TYPE = 432
const FORGE_LOADER_TYPE = 1
const FORGE_INSTALL_METHOD = 3
// Forge's own maven has no file of this name; CurseForge's copy answers for every build.
const FORGE_JAR_REPOSITORY = 'https://modloaders.forgecdn.net/647622546/maven/net/minecraftforge/forge'
const DEFAULT_MINECRAFT_ROOT = join('curseforge', 'minecraft')
const NO_DATE = '0001-01-01T00:00:00'
const NO_SYNC_PROFILE = '00000000-0000-0000-0000-000000000000'

/** The two files a Forge installer carries, as text. */
export interface ForgeProfile {
  versionJson: string
  installProfileJson: string
}

export interface CurseForgeInstance {
  /** Folder name, the same every time, so the instance is updated instead of repeated. */
  id: string
  name: string
  minecraftVersion: string
  pack: ModPack
  memoryMb: number
  /** Game folders on this PC that already hold the pack. */
  packCopies: string[]
  readForgeProfile(): Promise<ForgeProfile>
}

interface LoaderBlock {
  name?: string
  minecraftVersion?: string
}

interface SavedInstance {
  name?: string
  baseModLoader?: LoaderBlock
  gameVersion?: string
}

async function readForeignJson<T>(path: string): Promise<T | undefined> {
  try {
    return await readJsonIfExists<T>(path)
  } catch (error) {
    console.warn('Arquivo do CurseForge não lido', path, error)
    return undefined
  }
}

/** Where CurseForge keeps its profiles, wherever the player moved them to. Undefined without CurseForge. */
export async function findCurseForgeInstances(curseForgeDir: string): Promise<string | undefined> {
  const storage = await readForeignJson<Record<string, unknown>>(join(curseForgeDir, STORAGE_FILE))
  if (!storage) return undefined
  const settings = storage[MINECRAFT_SETTINGS_KEY]
  // Nothing chosen yet: CurseForge uses its usual folder.
  if (typeof settings !== 'string') return join(homedir(), DEFAULT_MINECRAFT_ROOT, INSTANCES_FOLDER)
  try {
    const { minecraftRoot } = JSON.parse(settings) as { minecraftRoot?: string }
    return minecraftRoot ? join(minecraftRoot, INSTANCES_FOLDER) : undefined
  } catch (error) {
    console.warn('Pasta do CurseForge não lida', error)
    return undefined
  }
}

/** The player's own profiles keep their names: ours steps aside. */
async function freeName(instances: string, folder: string, name: string): Promise<string> {
  for (const other of await readdir(instances)) {
    if (other === folder) continue
    const taken = (await readForeignJson<SavedInstance>(join(instances, other, INSTANCE_FILE)))?.name
    if (taken?.toLowerCase() === name.toLowerCase()) return `${name} (Glub Glub)`
  }
  return name
}

/** A player whose own profile can already play this pack gets no second one; theirs receives the mods. */
async function hasOwnProfile(instances: string, { packCopies, minecraftVersion, pack }: CurseForgeInstance): Promise<boolean> {
  const here = resolve(instances).toLowerCase()
  for (const dir of packCopies.filter((copy) => resolve(dirname(copy)).toLowerCase() === here)) {
    const theirs = await readForeignJson<SavedInstance>(join(dir, INSTANCE_FILE))
    if (theirs?.gameVersion !== minecraftVersion) continue
    if (isSameLoader(theirs.baseModLoader?.name, `${pack.loader}-${pack.loaderVersion}`, minecraftVersion)) return true
  }
  return false
}

export async function findCurseForgeGameDir(curseForgeDir: string, repo: WorldRepo): Promise<string | undefined> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  const folder = instances && join(instances, prismInstanceId(repo))
  return folder && (await pathExists(join(folder, INSTANCE_FILE))) ? folder : undefined
}

export async function renameCurseForgeInstance(curseForgeDir: string, from: WorldRepo, to: WorldRepo): Promise<void> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  if (!instances) return
  const source = join(instances, prismInstanceId(from))
  const target = join(instances, prismInstanceId(to))
  if (!(await pathExists(source))) return
  if (source !== target) await moveFolder(source, target)
  const path = join(target, INSTANCE_FILE)
  const saved = await readForeignJson<SavedInstance>(path)
  if (saved) await writeJsonAtomic(path, { ...saved, name: await freeName(instances, prismInstanceId(to), to.name), installPath: target + sep })
}

// Fabric's name carries the game version too. A prefix alone would take 47.4.28 for 47.4.2.
const isSameLoader = (name: string | undefined, loaderName: string, minecraftVersion: string): boolean =>
  name === loaderName || name === `${loaderName}-${minecraftVersion}`

/** A block CurseForge itself wrote for the same loader is the surest one there is. */
async function findLoaderBlock(instances: string, name: string, minecraftVersion: string): Promise<LoaderBlock | undefined> {
  for (const folder of await readdir(instances)) {
    const block = (await readForeignJson<SavedInstance>(join(instances, folder, INSTANCE_FILE)))?.baseModLoader
    if (block?.minecraftVersion === minecraftVersion && isSameLoader(block.name, name, minecraftVersion)) return block
  }
  return undefined
}

async function forgeLoaderBlock({ pack, minecraftVersion, readForgeProfile }: CurseForgeInstance): Promise<LoaderBlock> {
  const forgeVersion = pack.loaderVersion
  const build = `${minecraftVersion}-${forgeVersion}`
  const name = `forge-${forgeVersion}`
  const { versionJson, installProfileJson } = await readForgeProfile()
  return {
    forgeVersion,
    name,
    type: FORGE_LOADER_TYPE,
    downloadUrl: `${FORGE_JAR_REPOSITORY}/${build}/forge-${build}.jar`,
    filename: `forge-${build}.jar`,
    installMethod: FORGE_INSTALL_METHOD,
    latest: false,
    recommended: false,
    // CurseForge names the version after the loader alone.
    versionJson: JSON.stringify({ ...JSON.parse(versionJson), id: name }),
    librariesInstallLocation: `{0}\\libraries\\net\\minecraftforge\\forge\\${build}`,
    minecraftVersion,
    installProfileJson
  } as LoaderBlock
}

const newInstance = (folder: string, { name, memoryMb }: CurseForgeInstance, guid: string): object => ({
  isUnlocked: true,
  javaArgsOverride: null,
  lastPlayed: NO_DATE,
  playedCount: 0,
  manifest: null,
  installedModpack: null,
  projectID: 0,
  fileID: 0,
  fileDate: NO_DATE,
  customAuthor: null,
  profileImagePath: null,
  modpackOverrides: [],
  isMemoryOverride: true,
  allocatedMemory: memoryMb,
  isVanilla: false,
  guid,
  gameTypeID: MINECRAFT_GAME_TYPE,
  installPath: folder + sep,
  name,
  cachedScans: [],
  isValid: true,
  isEnabled: true,
  lastPreviousMatchUpdate: NO_DATE,
  lastRefreshAttempt: NO_DATE,
  gameVersionFlavor: null,
  gameVersionTypeId: null,
  preferenceAlternateFile: false,
  preferenceAutoInstallUpdates: false,
  preferenceQuickDeleteLibraries: false,
  preferenceDeleteSavedVariables: false,
  preferenceProcessFileCommands: true,
  preferenceReleaseType: 1,
  preferenceModdingFolderPath: null,
  syncProfile: {
    PreferenceEnabled: false,
    PreferenceAutoSync: true,
    PreferenceAutoDelete: false,
    PreferenceBackupSavedVariables: false,
    GameInstanceGuid: NO_SYNC_PROFILE,
    SyncProfileID: 0,
    SavedVariablesProfile: null,
    LastSyncDate: NO_DATE
  },
  wasNameManuallyChanged: false,
  installDate: new Date().toISOString(),
  installedAddons: []
})

/**
 * Creates or updates the group's profile and returns its game folder. Undefined without CurseForge, and for a
 * loader it has no block for.
 */
export async function saveCurseForgeInstance(curseForgeDir: string, instance: CurseForgeInstance): Promise<string | undefined> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  if (!instances || !(await pathExists(instances))) return undefined
  const { id, minecraftVersion, pack } = instance
  const folder = join(instances, id)
  const path = join(folder, INSTANCE_FILE)
  const saved = await readForeignJson<SavedInstance>(path)
  // One CurseForge wrote and we cannot read stays as it is.
  if (!saved && (await pathExists(path))) return folder
  const loaderName = `${pack.loader}-${pack.loaderVersion}`
  const isCurrent = saved?.gameVersion === minecraftVersion && isSameLoader(saved.baseModLoader?.name, loaderName, minecraftVersion)
  // CurseForge rewrites this file, so it is only touched when the game or the loader changes.
  if (isCurrent) return folder
  if (!saved && (await hasOwnProfile(instances, instance))) return undefined
  const existing = await findLoaderBlock(instances, loaderName, minecraftVersion)
  const baseModLoader = existing ?? (pack.loader === 'forge' ? await forgeLoaderBlock(instance) : undefined)
  if (!baseModLoader) return undefined
  await mkdir(folder, { recursive: true })
  const guid = randomUUID()
  if (!saved) await writeFileAtomic(join(folder, CLIENT_FILE), Buffer.from(guid))
  await writeJsonAtomic(path, { ...(saved ?? newInstance(folder, { ...instance, name: await freeName(instances, id, instance.name) }, guid)), baseModLoader, gameVersion: minecraftVersion })
  return folder
}
