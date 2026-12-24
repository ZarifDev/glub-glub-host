import type { Dirent } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isSafeRelativePath } from '../storage/safe-path'
import { isMissingFileError, readFileIfExists, readOwnJson, statIfExists } from '../storage/stored-file'

export const MODS_FOLDER = 'mods'
/** What the app put in a game folder. */
export const INSTALLED_RECORD = 'glub-glub-mods.json'
/** Touched in the game folder whenever its mods change, so a game opened before that is told apart. */
export const MODS_CHANGED_FILE = 'glub-glub-mods-changed'
/** A pack has thousands of tiny files, and each one waits for the disk to answer. */
export const SMALL_FILES_CONCURRENCY = 16

/** Sent even when nothing tells where they came from: this is what they are for in any modpack. */
const USUAL_FOLDERS = ['config', 'defaultconfigs', 'kubejs', 'scripts', 'resourcepacks', 'shaderpacks']
const ONLY_FOR_PLAYERS = new Set(['resourcepacks', 'shaderpacks'])
/** The game's, the launcher's and the player's. A pack neither brings them nor may write there, whatever its list says. */
const NEVER_OF_PACK = new Set([MODS_FOLDER, 'coremods', 'saves', 'logs', 'crash-reports', 'screenshots', 'server-resource-packs', 'versions',
  'libraries', 'assets', 'natives', 'bin', 'runtime', 'downloads', 'backups', 'world', 'stats'])
// Hidden ones are caches, and the others would be read as options by the program that zips.
const UNUSUAL_START = /^[.@-]/
const APP_FOLDER_START = /^glub-glub/i
const FIRST_RUN_FOLDER = 'logs'
// Where the launchers that keep it write down what came with the pack.
const PACK_RECORDS = ['flame', 'mrpack'].flatMap((folder) => ['overrides.txt', 'client-overrides.txt'].map((file) => join(folder, file)))

export const rootOf = (file: string): string => file.split('/')[0]

const canBeOfPack = (folder: string): boolean => !NEVER_OF_PACK.has(folder.toLowerCase()) && !UNUSUAL_START.test(folder) && !APP_FOLDER_START.test(folder)

/** A list or archive from the group could name any file, such as a jar in the mods folder. */
export const isPackFolderFile = (file: string): boolean => isSafeRelativePath(file) && file.includes('/') && canBeOfPack(rootOf(file))

/** Any other may hold what a mod saves for the player, such as a map. */
export const isUsualFolder = (folder: string): boolean => USUAL_FOLDERS.includes(folder.toLowerCase())

export const isForServer = (folder: string): boolean => !ONLY_FOR_PLAYERS.has(folder.toLowerCase())

async function readPackRecords(gameDir: string): Promise<string[]> {
  const records = await Promise.all(PACK_RECORDS.map((record) => readFileIfExists(join(dirname(gameDir), record))))
  return records.flatMap((record) => record?.toString('utf8').split(/\r?\n/) ?? []).filter((file) => file.includes('/')).map(rootOf)
}

/**
 * What a launcher unpacks is there before the game first runs, and what the mods make of the player comes after. Copying
 * the folder dates everything anew, in the order of the names, and then the mods come after the logs and nothing is told.
 */
async function foldersBeforeFirstRun(gameDir: string, folders: string[]): Promise<string[]> {
  const firstRun = (await statIfExists(join(gameDir, FIRST_RUN_FOLDER)))?.birthtimeMs
  if (firstRun === undefined) return folders
  const mods = await statIfExists(join(gameDir, MODS_FOLDER))
  if (!mods || mods.birthtimeMs >= firstRun) return []
  const born = await Promise.all(folders.map(async (folder) => (await stat(join(gameDir, folder))).birthtimeMs))
  return folders.filter((_, index) => born[index] < firstRun)
}

/** The folders of a game that belong to its modpack, by where they came from and not by a list of mods. `known` are the ones already sent. */
export async function findPackFolders(gameDir: string, known: string[] = []): Promise<string[]> {
  let entries: Dirent[]
  try {
    entries = await readdir(gameDir, { withFileTypes: true })
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
  const present = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name).filter(canBeOfPack)
  const { extraFiles = [] } = (await readOwnJson<{ extraFiles?: string[] }>(join(gameDir, INSTALLED_RECORD))) ?? {}
  // The app brings the player's maps from one launcher to another, also before the first run: there dates say nothing.
  const isTouchedByApp = entries.some(({ name }) => APP_FOLDER_START.test(name))
  const early = isTouchedByApp ? [] : await foldersBeforeFirstRun(gameDir, present)
  const ofPack = new Set([...USUAL_FOLDERS, ...known, ...extraFiles.map(rootOf), ...(await readPackRecords(gameDir)), ...early])
  return present.filter((folder) => ofPack.has(folder))
}
