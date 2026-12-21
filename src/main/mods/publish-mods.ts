import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { makeWorkFolder } from '../storage/work-folder'
import { basename, join } from 'node:path'
import type { ModFile, ModLoader, ModPack, TransferProgress, WorldRepo } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { openReleaseStore, type ReleaseStore } from '../github/release-assets'
import { hashFile, type ProgressListener } from '../setup/download-file'
import { pathExists } from '../storage/stored-file'
import { packTitle, readInstalledModpack } from './detect-modpack'
import { findGameFolder } from './game-folder'
import { latestLoaderVersion } from './mod-loader'
import { findModSources } from './modrinth'
import { zipFolders } from './pack-archive'
import { EXTRA_FOLDERS, MODS_FOLDER, PLAYER_FOLDERS } from './pack-folders'
import { readPackLoaderVersion } from './pack-loader-version'

export const MODS_RELEASE_TAG = 'mods'
const noModsMessage = (gameDir: string): string => `Sem mods em "${basename(gameDir)}"`

export interface PublishRequest {
  signal: AbortSignal
  repo: WorldRepo
  credentials: GitHubCredentials
  folder: string
  /** Jars of the folder that are not of the pack, by name. */
  skippedMods?: Set<string>
  loader: ModLoader
  minecraftVersion: string
  onProgress: ProgressListener
}

interface LocalJar {
  name: string
  path: string
  sha1: string
  size: number
}

async function readJars(gameDir: string, skipped?: Set<string>): Promise<LocalJar[]> {
  const modsDir = join(gameDir, MODS_FOLDER)
  const entries = (await pathExists(modsDir)) ? await readdir(modsDir, { withFileTypes: true }) : []
  const names = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.jar') && !skipped?.has(entry.name)).map((entry) => entry.name)
  if (names.length === 0) throw new Error(noModsMessage(gameDir))
  return Promise.all(
    names.map(async (name) => {
      const path = join(modsDir, name)
      return { name, path, sha1: (await hashFile(path, 'sha1'))!, size: (await stat(path)).size }
    })
  )
}

export interface Archive {
  path: string
  sha1: string
  size: number
}

export async function zipExtras(gameDir: string, workDir: string): Promise<Archive | undefined> {
  const folders = []
  for (const folder of [...EXTRA_FOLDERS, ...PLAYER_FOLDERS]) {
    if (await pathExists(join(gameDir, folder))) folders.push(folder)
  }
  if (folders.length === 0) return undefined
  const path = join(workDir, 'extras.zip')
  await zipFolders(gameDir, folders, path)
  return { path, sha1: (await hashFile(path, 'sha1'))!, size: (await stat(path)).size }
}

/** Counts only what has to be uploaded; files a previous try already sent pass at once. */
async function uploadAll(jars: LocalJar[], extras: Archive | undefined, store: ReleaseStore, onProgress: ProgressListener, signal: AbortSignal) {
  const sources = await findModSources(jars.map((jar) => jar.sha1), signal)
  const totalBytes = jars.filter((jar) => !sources.has(jar.sha1)).reduce((sum, jar) => sum + jar.size, extras?.size ?? 0)
  const progress: TransferProgress = { doneBytes: 0, totalBytes }
  const upload = async (asset: string, { path, size }: { path: string; size: number }): Promise<string> => {
    const url = await store.put(asset, () => readFile(path))
    progress.doneBytes += size
    onProgress({ ...progress })
    return url
  }
  onProgress({ ...progress })
  const files: ModFile[] = []
  for (const jar of jars) {
    const { name, sha1, size } = jar
    // ponytail: a client-only mod Modrinth does not know goes to the server too; read the jar's metadata if one crashes it.
    const source = sources.get(sha1) ?? { url: await upload(`${sha1}.jar`, jar), isClientOnly: false }
    files.push({ name, sha1, size, ...source })
  }
  const archive = extras && { sha1: extras.sha1, size: extras.size, url: await upload(`${extras.sha1}.zip`, extras) }
  return { files, extras: archive }
}

/** Mods on Modrinth are listed by address; only the rest is uploaded to the group's repository. */
export async function publishMods({ repo, credentials, folder, skippedMods, loader, minecraftVersion, onProgress, signal }: PublishRequest): Promise<ModPack> {
  const gameDir = await findGameFolder(folder)
  signal.throwIfAborted()
  const jars = await readJars(gameDir, skippedMods)
  signal.throwIfAborted()
  const loaderVersion = (await readPackLoaderVersion(gameDir, loader)) ?? (await latestLoaderVersion(loader, minecraftVersion))
  const store = await openReleaseStore(repo, credentials, MODS_RELEASE_TAG, signal)
  const workDir = await makeWorkFolder('mods')
  try {
    const installed = await readInstalledModpack(folder)
    return { name: installed ? packTitle(installed) : basename(folder), loader, loaderVersion, ...(await uploadAll(jars, await zipExtras(gameDir, workDir), store, onProgress, signal)) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}
