import { cp, mkdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ModFile, ModLoader, ModPack } from '../../shared/contract'
import { isModJar } from '../../shared/pack-file'
import { downloadVerified } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { pathExists } from '../storage/stored-file'
import { isPackFolderFile, MODS_FOLDER, rootOf } from './pack-folders'

export const MODRINTH_INDEX_FILE = 'modrinth.index.json'
const OVERRIDES_FOLDER = 'overrides'
const CLIENT_OVERRIDES_FOLDER = 'client-overrides'
const LOADER_IDS: Record<ModLoader, string> = { forge: 'forge', neoforge: 'neoforge', fabric: 'fabric-loader', quilt: 'quilt-loader' }
const UNSUPPORTED = 'unsupported'
const UNSUPPORTED_LOADER_MESSAGE = 'O pack usa um carregador desconhecido'
const INVALID_INDEX_MESSAGE = 'Lista do pack inválida'

interface IndexedFile {
  path: string
  hashes: { sha1: string }
  env?: { client?: string; server?: string }
  downloads: string[]
  fileSize: number
}

export interface ModrinthIndex {
  pack: Pick<ModPack, 'name' | 'loader' | 'loaderVersion'>
  minecraftVersion: string
  files: IndexedFile[]
}

export function parseModrinthIndex(json: string): ModrinthIndex {
  const raw = JSON.parse(json) as { name?: string; versionId?: string; dependencies?: Record<string, string>; files?: IndexedFile[] }
  const { dependencies = {}, files = [] } = raw
  const loader = (Object.keys(LOADER_IDS) as ModLoader[]).find((known) => dependencies[LOADER_IDS[known]])
  if (!loader) throw new Error(UNSUPPORTED_LOADER_MESSAGE)
  if (!dependencies['minecraft'] || !files.every(({ path, hashes, downloads }) => path && hashes?.sha1 && downloads?.[0]?.startsWith('https://'))) throw new Error(INVALID_INDEX_MESSAGE)
  return {
    pack: { name: [raw.name, raw.versionId].filter(Boolean).join(' ') || undefined, loader, loaderVersion: dependencies[LOADER_IDS[loader]] },
    minecraftVersion: dependencies['minecraft'],
    files
  }
}

/** The mods it lists by address, and the folder with everything else it brings, some of which it also lists by address. */
export async function unpackModrinth({ files }: ModrinthIndex, extracted: string, signal: AbortSignal): Promise<{ mods: ModFile[]; gameDir: string }> {
  const gameDir = join(extracted, OVERRIDES_FOLDER)
  await mkdir(gameDir, { recursive: true })
  const forPlayers = join(extracted, CLIENT_OVERRIDES_FOLDER)
  if (await pathExists(forPlayers)) await cp(forPlayers, gameDir, { recursive: true })
  const isMod = ({ path }: IndexedFile): boolean => rootOf(path) === MODS_FOLDER && isModJar(path)
  await runConcurrently(files.filter((file) => !isMod(file) && isPackFolderFile(file.path)), async ({ path, hashes, downloads }, abort) => {
    await mkdir(dirname(join(gameDir, path)), { recursive: true })
    await downloadVerified(downloads[0], join(gameDir, path), { algorithm: 'sha1', digest: hashes.sha1 }, () => undefined, abort)
  }, signal)
  const mods = files.filter(isMod).map(({ path, hashes, downloads, fileSize, env }) => ({
    name: basename(path), sha1: hashes.sha1, size: fileSize, url: downloads[0], isClientOnly: env?.server === UNSUPPORTED
  }))
  return { mods, gameDir }
}
