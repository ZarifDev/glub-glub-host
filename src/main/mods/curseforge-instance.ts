import { randomUUID } from 'node:crypto'
import { mkdir, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import type { ModLoader, ModPack, WorldRepo } from '../../shared/contract'
import { pathExists, readJsonIfExists, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'
import { moveFolder } from '../world/move-folder'
import { hasInstaller, installerPlace } from './loader-releases'
import { prismInstanceId } from './prism-instance'

/** Inside the PC's application data. */
export const CURSEFORGE_DATA_FOLDER = 'CurseForge'
// CurseForge's own files. None is documented, so whatever cannot be read leaves CurseForge alone.
const STORAGE_FILE = 'storage.json'
const MINECRAFT_SETTINGS_KEY = 'minecraft-settings'
const INSTANCES_FOLDER = 'Instances'
// The launcher's own folder, beside the profiles: versions and libraries of every one of them.
const LAUNCHER_FOLDER = 'Install'
export const CURSEFORGE_PROFILE_FILE = 'minecraftinstance.json'
const CLIENT_FILE = '.curseclient'
// CurseForge's copy of every profile, which it launches from without reading the profile's own file again.
const KNOWN_INSTANCES_FILE = join('agent', 'GameInstances', 'MinecraftGameInstance.json')
const MINECRAFT_GAME_TYPE = 432
// CurseForge's own number for each loader, and for how it is installed.
const LOADER_TYPES: Record<ModLoader, { type: number; installMethod: number }> = {
  forge: { type: 1, installMethod: 3 },
  fabric: { type: 4, installMethod: 4 },
  quilt: { type: 5, installMethod: 5 },
  neoforge: { type: 6, installMethod: 6 }
}
// Forge's own maven has no file of this name; CurseForge's copy answers for every build.
const FORGE_JAR_REPOSITORY = 'https://modloaders.forgecdn.net/647622546/maven/net/minecraftforge/forge'
const DEFAULT_MINECRAFT_ROOT = join('curseforge', 'minecraft')
const NO_DATE = '0001-01-01T00:00:00'
const NO_SYNC_PROFILE = '00000000-0000-0000-0000-000000000000'

/** The files that describe a loader, as text. */
export interface LoaderProfile {
  versionJson: string
  installProfileJson?: string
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
  readLoaderProfile(): Promise<LoaderProfile>
  /** Runs the loader's own installer on a launcher folder, once per build. */
  installForge(minecraftDir: string): Promise<void>
}

interface LoaderBlock {
  name?: string
  minecraftVersion?: string
  installProfileJson?: string
}

interface SavedInstance {
  name?: string
  installPath?: string
  baseModLoader?: LoaderBlock | null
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
  if (settings == null) return join(homedir(), DEFAULT_MINECRAFT_ROOT, INSTANCES_FOLDER)
  try {
    const config = typeof settings === 'string' ? JSON.parse(settings) : settings
    const root = config?.minecraftRoot
    return typeof root === 'string' && isAbsolute(root) ? join(root, INSTANCES_FOLDER) : undefined
  } catch (error) {
    console.warn('Pasta do CurseForge não lida', error)
    return undefined
  }
}

/** The player's own profiles keep their names: ours steps aside. */
async function freeName(instances: string, folder: string, name: string): Promise<string> {
  for (const other of await readdir(instances)) {
    if (other === folder) continue
    const taken = (await readForeignJson<SavedInstance>(join(instances, other, CURSEFORGE_PROFILE_FILE)))?.name
    if (taken?.toLowerCase() === name.toLowerCase()) return `${name} (Glub Glub)`
  }
  return name
}

/** A player whose own profile can already play this pack gets no second one; theirs receives the mods. */
async function hasOwnProfile(instances: string, { packCopies, minecraftVersion, pack }: CurseForgeInstance): Promise<boolean> {
  const here = resolve(instances).toLowerCase()
  for (const dir of packCopies.filter((copy) => resolve(dirname(copy)).toLowerCase() === here)) {
    const theirs = await readForeignJson<SavedInstance>(join(dir, CURSEFORGE_PROFILE_FILE))
    if (theirs?.gameVersion !== minecraftVersion) continue
    if (isSameLoader(theirs.baseModLoader?.name, nameOf(pack), minecraftVersion)) return true
  }
  return false
}

export async function findCurseForgeGameDir(curseForgeDir: string, repo: WorldRepo): Promise<string | undefined> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  const folder = instances && join(instances, prismInstanceId(repo))
  return folder && (await pathExists(join(folder, CURSEFORGE_PROFILE_FILE))) ? folder : undefined
}

export async function renameCurseForgeInstance(curseForgeDir: string, from: WorldRepo, to: WorldRepo): Promise<void> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  if (!instances) return
  const source = join(instances, prismInstanceId(from))
  const target = join(instances, prismInstanceId(to))
  if (!(await pathExists(source))) return
  if (source !== target) await moveFolder(source, target)
  const path = join(target, CURSEFORGE_PROFILE_FILE)
  const saved = await readForeignJson<SavedInstance>(path)
  if (saved) await writeJsonAtomic(path, { ...saved, name: await freeName(instances, prismInstanceId(to), to.name), installPath: target + sep })
}

const nameOf = ({ loader, loaderVersion }: ModPack): string => `${loader}-${loaderVersion}`

// Fabric's name carries the game version too. A prefix alone would take 47.4.28 for 47.4.2.
const isSameLoader = (name: string | undefined, loaderName: string, minecraftVersion: string): boolean =>
  name === loaderName || name === `${loaderName}-${minecraftVersion}`

/**
 * CurseForge's run of Forge's install steps fails on a profile it did not make: values it does not fill in, and a
 * Forge file of its own that is empty. The app installs Forge itself, so the profile carries no step. Returns
 * the same block when there is none.
 */
function withoutInstallSteps(block: LoaderBlock): LoaderBlock {
  if (!block.installProfileJson) return block
  let profile: { processors?: unknown[] }
  try {
    profile = JSON.parse(block.installProfileJson)
  } catch (error) {
    console.warn('Perfil de instalação do Forge não lido', error)
    return block
  }
  if (!Array.isArray(profile?.processors) || !profile.processors.length) return block
  return { ...block, installProfileJson: JSON.stringify({ ...profile, processors: [] }) }
}

/** Only lasts with CurseForge closed: open, it writes its own copy back, and the next preparation tries again. */
async function repairKnownInstance(curseForgeDir: string, folder: string, loaderName: string, minecraftVersion: string): Promise<void> {
  const path = join(curseForgeDir, KNOWN_INSTANCES_FILE)
  const known = await readForeignJson<SavedInstance[]>(path)
  if (!Array.isArray(known)) return
  const here = resolve(folder).toLowerCase()
  let hasFixed = false
  const repaired = known.map((entry) => {
    if (!entry.installPath || resolve(entry.installPath).toLowerCase() !== here || !entry.baseModLoader) return entry
    if (entry.gameVersion !== minecraftVersion || !isSameLoader(entry.baseModLoader.name, loaderName, minecraftVersion)) return entry
    const baseModLoader = withoutInstallSteps(entry.baseModLoader)
    hasFixed ||= baseModLoader !== entry.baseModLoader
    return { ...entry, baseModLoader }
  })
  if (hasFixed) await writeJsonAtomic(path, repaired)
}

/** A block CurseForge itself wrote for the same loader is the surest one there is. */
async function findLoaderBlock(instances: string, name: string, minecraftVersion: string): Promise<LoaderBlock | undefined> {
  for (const folder of await readdir(instances)) {
    const block = (await readForeignJson<SavedInstance>(join(instances, folder, CURSEFORGE_PROFILE_FILE)))?.baseModLoader
    if (block?.minecraftVersion === minecraftVersion && isSameLoader(block.name, name, minecraftVersion)) return block
  }
  return undefined
}

function placeOf({ loader, loaderVersion }: ModPack, minecraftVersion: string): { filename: string; downloadUrl: string; folder: string } {
  if (loader === 'fabric' || loader === 'quilt') {
    const { site, path } = loader === 'fabric'
      ? { site: 'https://maven.fabricmc.net', path: 'net/fabricmc/fabric-loader' }
      : { site: 'https://maven.quiltmc.org/repository/release', path: 'org/quiltmc/quilt-loader' }
    const filename = `${loader}-loader-${loaderVersion}.jar`
    return { filename, downloadUrl: `${site}/${path}/${loaderVersion}/${filename}`, folder: `libraries/${path}/${loaderVersion}` }
  }
  const { url, libraryFolder, build } = installerPlace({ loader, loaderVersion }, minecraftVersion)
  if (loader === 'neoforge') return { filename: url.split('/').pop()!, downloadUrl: url, folder: libraryFolder }
  return { filename: `forge-${build}.jar`, downloadUrl: `${FORGE_JAR_REPOSITORY}/${build}/forge-${build}.jar`, folder: libraryFolder }
}

async function loaderBlock({ pack, minecraftVersion, readLoaderProfile }: CurseForgeInstance): Promise<LoaderBlock> {
  const { versionJson, installProfileJson } = await readLoaderProfile()
  const { filename, downloadUrl, folder } = placeOf(pack, minecraftVersion)
  const name = hasInstaller(pack.loader) ? nameOf(pack) : `${nameOf(pack)}-${minecraftVersion}`
  return {
    forgeVersion: pack.loaderVersion,
    name,
    ...LOADER_TYPES[pack.loader],
    downloadUrl,
    filename,
    latest: false,
    recommended: false,
    // CurseForge names the version after the loader alone.
    versionJson: JSON.stringify({ ...JSON.parse(versionJson), id: name }),
    librariesInstallLocation: `{0}\\${folder.replaceAll('/', '\\')}`,
    minecraftVersion,
    installProfileJson
  } as LoaderBlock
}

const newInstance = (folder: string, { name, memoryMb }: Pick<CurseForgeInstance, 'name' | 'memoryMb'>, guid: string): object => ({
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

/** The same for a group without mods, whose game has no loader to look after. */
export async function saveUnmoddedCurseForgeInstance(curseForgeDir: string, instance: Pick<CurseForgeInstance, 'id' | 'name' | 'minecraftVersion' | 'memoryMb'>): Promise<string | undefined> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  if (!instances || !(await pathExists(instances))) return undefined
  const { id, name, minecraftVersion } = instance
  const folder = join(instances, id)
  const path = join(folder, CURSEFORGE_PROFILE_FILE)
  const saved = await readForeignJson<SavedInstance>(path)
  if (!saved && (await pathExists(path))) return folder
  if (saved?.gameVersion === minecraftVersion && !saved.baseModLoader) return folder
  await mkdir(folder, { recursive: true })
  const guid = randomUUID()
  if (!saved) await writeFileAtomic(join(folder, CLIENT_FILE), Buffer.from(guid))
  const profile = saved ?? newInstance(folder, { name: await freeName(instances, id, name), memoryMb: instance.memoryMb }, guid)
  await writeJsonAtomic(path, { ...profile, baseModLoader: null, isVanilla: true, gameVersion: minecraftVersion })
  return folder
}

/**
 * Creates or updates the group's profile and returns its game folder. Undefined without CurseForge, and where the
 * player's own profile already plays this pack.
 */
export async function saveCurseForgeInstance(curseForgeDir: string, instance: CurseForgeInstance): Promise<string | undefined> {
  const instances = await findCurseForgeInstances(curseForgeDir)
  if (!instances || !(await pathExists(instances))) return undefined
  const { id, minecraftVersion, pack } = instance
  const folder = join(instances, id)
  const path = join(folder, CURSEFORGE_PROFILE_FILE)
  const saved = await readForeignJson<SavedInstance>(path)
  // One CurseForge wrote and we cannot read stays as it is.
  if (!saved && (await pathExists(path))) return folder
  const loaderName = nameOf(pack)
  const isInstalled = hasInstaller(pack.loader)
  const isCurrent = saved?.gameVersion === minecraftVersion && isSameLoader(saved.baseModLoader?.name, loaderName, minecraftVersion)
  const installForge = async (): Promise<void> => {
    if (isInstalled) await instance.installForge(join(dirname(instances), LAUNCHER_FOLDER))
  }
  // CurseForge rewrites this file, so it is only touched when the game or the loader changes.
  if (isCurrent) {
    if (!isInstalled) return folder
    await installForge()
    // Profiles written by earlier versions of the app still carry the steps.
    const fixed = withoutInstallSteps(saved.baseModLoader!)
    if (fixed !== saved.baseModLoader) await writeJsonAtomic(path, { ...saved, baseModLoader: fixed })
    await repairKnownInstance(curseForgeDir, folder, loaderName, minecraftVersion)
    return folder
  }
  if (!saved && (await hasOwnProfile(instances, instance))) return undefined
  const found = (await findLoaderBlock(instances, loaderName, minecraftVersion)) ?? (await loaderBlock(instance))
  await installForge()
  const baseModLoader = isInstalled ? withoutInstallSteps(found) : found
  await mkdir(folder, { recursive: true })
  const guid = randomUUID()
  if (!saved) await writeFileAtomic(join(folder, CLIENT_FILE), Buffer.from(guid))
  await writeJsonAtomic(path, { ...(saved ?? newInstance(folder, { ...instance, name: await freeName(instances, id, instance.name) }, guid)), baseModLoader, isVanilla: false, gameVersion: minecraftVersion })
  if (isInstalled) await repairKnownInstance(curseForgeDir, folder, loaderName, minecraftVersion)
  return folder
}
