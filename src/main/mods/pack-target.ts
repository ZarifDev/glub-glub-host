import { readdir, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { PackTarget } from '../../shared/contract'
import { isModJar, isPackArchive } from '../../shared/pack-file'
import { hashFile } from '../setup/download-file'
import { readJsonIfExists } from '../storage/stored-file'
import { CURSEFORGE_PROFILE_FILE } from './curseforge-instance'
import { MANIFEST_FILE, parseManifest } from './curseforge-pack'
import { findGameFolder } from './game-folder'
import { findGameVersion } from './modrinth'
import { MODRINTH_INDEX_FILE, parseModrinthIndex } from './modrinth-pack'
import { MODS_FOLDER } from './pack-folders'
import { detectPackLoader, INSTANCE_FILE } from './pack-loader-version'
import { jarEntryReader } from './server-mods'

const MINECRAFT_COMPONENT_ID = 'net.minecraft'
const ASKED_MODS = 30
const RELEASE_VERSION = /^\d+(\.\d+)+$/

async function readZipTarget(path: string): Promise<PackTarget> {
  const read = (entry: string) => jarEntryReader(dirname(path))(basename(path), entry)
  const manifest = await read(MANIFEST_FILE)
  if (manifest) {
    const { minecraftVersion, loader } = parseManifest(manifest)
    return { minecraftVersion, loader }
  }
  const index = await read(MODRINTH_INDEX_FILE)
  if (!index) return {}
  const { minecraftVersion, pack } = parseModrinthIndex(index)
  return { minecraftVersion, loader: pack.loader }
}

/** Asked of a few of its mods, so it works for a launcher that says nothing. The smallest are the quickest to read. */
async function askMods(gameDir: string): Promise<string | undefined> {
  const modsDir = join(gameDir, MODS_FOLDER)
  const jars = await Promise.all((await readdir(modsDir)).filter(isModJar).map(async (name) => ({ path: join(modsDir, name), size: (await stat(join(modsDir, name))).size })))
  const asked = jars.sort((one, other) => one.size - other.size).slice(0, ASKED_MODS)
  return findGameVersion((await Promise.all(asked.map(({ path }) => hashFile(path, 'sha1')))).filter((hash) => hash !== undefined))
}

/** Prism writes it beside the game folder, CurseForge inside. Where nothing is written, the mods tell. */
async function readFolderTarget(folder: string): Promise<PackTarget> {
  const gameDir = await findGameFolder(folder)
  const instance = await readJsonIfExists<{ components?: { uid: string; version?: string }[] }>(join(dirname(gameDir), INSTANCE_FILE))
  const profile = await readJsonIfExists<{ gameVersion?: string }>(join(gameDir, CURSEFORGE_PROFILE_FILE))
  const written = instance?.components?.find(({ uid }) => uid === MINECRAFT_COMPONENT_ID)?.version ?? profile?.gameVersion
  const loader = await detectPackLoader(gameDir)
  const minecraftVersion = written ?? (await askMods(gameDir).catch((error: unknown) => void console.warn('Versão não descoberta pelos mods', error)))
  return { minecraftVersion, loader }
}

/** Empty when it cannot be told: the person still chooses the version. */
export async function readPackTarget(path: string): Promise<PackTarget> {
  try {
    const { minecraftVersion, loader } = await (isPackArchive(path) ? readZipTarget(path) : readFolderTarget(path))
    return { minecraftVersion: minecraftVersion && RELEASE_VERSION.test(minecraftVersion) ? minecraftVersion : undefined, loader }
  } catch (error) {
    console.warn('Versão do modpack não lida', error)
    return {}
  }
}
