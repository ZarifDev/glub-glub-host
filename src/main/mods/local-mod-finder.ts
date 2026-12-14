import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ModFile } from '../../shared/contract'
import { hashFile } from '../setup/download-file'
import { isMissingFileError, readJsonIfExists } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'
import { findInstancesFolder } from './prism-instance'
import { findCurseForgeInstances } from './curseforge-instance'

/** Path of a jar already on this PC with exactly the bytes the list asks for. */
export type FindLocalMod = (file: ModFile) => Promise<string | undefined>

// Prism keeps the game in `minecraft` or `.minecraft` inside each instance.
export const INSTANCE_GAME_FOLDERS = ['minecraft', '.minecraft']

async function listFolders(parent: string): Promise<string[]> {
  try {
    return (await readdir(parent, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => join(parent, entry.name))
  } catch (error) {
    if (isMissingFileError(error)) return []
    throw error
  }
}

interface LauncherProfiles {
  profiles?: Record<string, { gameDir?: unknown }>
}

/** Game folders the player pointed an installation at, as the official launcher and those like it record them. */
async function listProfileGameDirs(minecraftDir: string): Promise<string[]> {
  try {
    const saved = await readJsonIfExists<LauncherProfiles>(join(minecraftDir, 'launcher_profiles.json'))
    return Object.values(saved?.profiles ?? {}).flatMap(({ gameDir }) => (typeof gameDir === 'string' ? [gameDir] : []))
  } catch (error) {
    console.warn('Perfis do launcher não lidos', error)
    return []
  }
}

/** The mods folders of the launchers players usually play packs with, in their default places. */
export async function listLauncherModFolders(): Promise<string[]> {
  const appData = process.env['APPDATA'] ?? join(homedir(), 'AppData', 'Roaming')
  const minecraftDir = join(appData, '.minecraft')
  const prismDir = join(appData, 'PrismLauncher')
  const movedPrism = await findInstancesFolder(prismDir)
  const movedCurseForge = await findCurseForgeInstances(join(appData, 'CurseForge'))
  const nestedParents = [join(prismDir, 'instances'), join(appData, 'PolyMC', 'instances'), ...(movedPrism ? [movedPrism] : [])]
  const nested = (await Promise.all(nestedParents.map(listFolders))).flat()
  const flatParents = [
    ...(movedCurseForge ? [movedCurseForge] : []),
    join(homedir(), 'curseforge', 'minecraft', 'Instances'),
    join(homedir(), 'Documents', 'curseforge', 'minecraft', 'Instances'),
    join(appData, 'ModrinthApp', 'profiles'),
    join(appData, 'ATLauncher', 'instances'),
    // TLauncher and others can keep one game folder per installed version.
    join(minecraftDir, 'versions')
  ]
  const flat = (await Promise.all(flatParents.map(listFolders))).flat()
  const gdLauncher = (await listFolders(join(appData, 'gdlauncher_carbon', 'data', 'instances'))).map((instance) => join(instance, 'instance'))
  const gameDirs = [
    minecraftDir,
    ...nested.flatMap((instance) => INSTANCE_GAME_FOLDERS.map((folder) => join(instance, folder))),
    ...flat,
    ...gdLauncher,
    ...(await listProfileGameDirs(minecraftDir))
  ]
  return [...new Set(gameDirs.map((gameDir) => join(gameDir, MODS_FOLDER)))]
}

async function indexJarsBySize(folders: string[]): Promise<Map<number, string[]>> {
  const index = new Map<number, string[]>()
  for (const folder of folders) {
    try {
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (!entry.isFile()) continue
        const path = join(folder, entry.name)
        const { size } = await stat(path)
        index.set(size, [...(index.get(size) ?? []), path])
      }
    } catch (error) {
      if (!isMissingFileError(error)) throw error
    }
  }
  return index
}

/** Size narrows the candidates, then the hash decides: a file is reused only when its content is the one published, whatever its name. */
export function createLocalModFinder(folders: string[]): FindLocalMod {
  let index: Promise<Map<number, string[]>> | undefined
  return async (file) => {
    index ??= indexJarsBySize(folders)
    for (const path of (await index).get(file.size) ?? []) {
      if ((await hashFile(path, 'sha1')) === file.sha1) return path
    }
    return undefined
  }
}
