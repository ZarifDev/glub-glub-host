import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { makeWorkFolder } from '../storage/work-folder'
import { basename, join } from 'node:path'
import type { ModFile, ModLoader, ModPack, StoredRepo, TransferProgress } from '../../shared/contract'
import type { AssetStore } from '../group-storage/group-storage'
import { openGroupStorage, type StorageCredentials } from '../group-storage/open-group-storage'
import { hashFile, type ProgressListener } from '../setup/download-file'
import { HashCache } from '../sync/hash-cache'
import { runConcurrently } from '../storage/run-concurrently'
import { pathExists } from '../storage/stored-file'
import type { ExtrasCache } from './extras-cache'
import { findGameFolder } from './game-folder'
import { packNameOf } from './installed-packs'
import { latestLoaderVersion } from './loader-releases'
import { findModSources, type ModSource } from './modrinth'
import { MODS_FOLDER } from './pack-folders'
import { readPackLoaderVersion } from './pack-loader-version'
import type { PackExtras } from './pack-extras'
import { prepareExtras, sendExtras, type PreparedExtras } from './publish-extras'

// Most mods are small, and then the time goes in waiting for each answer.
const UPLOAD_CONCURRENCY = 8

const noModsMessage = (gameDir: string): string => `Sem mods em "${basename(gameDir)}"`

interface ContentRequest {
  signal: AbortSignal
  repo: StoredRepo
  credentials: StorageCredentials
  gameDir: string
  /** Jars of the folder that are not of the pack, by name. */
  skippedMods?: Set<string>
  /** What the group has now. */
  current?: ModPack
  /** Remembers each jar's hash, so only what changed is read again. Not for a folder that is thrown away. */
  jarHashesPath?: string
  extrasCache: ExtrasCache
  onProgress: ProgressListener
}

export interface PublishRequest extends Omit<ContentRequest, 'gameDir'> {
  folder: string
  loader: ModLoader
  minecraftVersion: string
}

interface LocalJar {
  name: string
  path: string
  sha1: string
  size: number
}

async function readJars(gameDir: string, hashes: HashCache, signal: AbortSignal, skipped?: Set<string>): Promise<LocalJar[]> {
  const modsDir = join(gameDir, MODS_FOLDER)
  const entries = (await pathExists(modsDir)) ? await readdir(modsDir, { withFileTypes: true }) : []
  const names = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.jar') && !skipped?.has(entry.name)).map((entry) => entry.name)
  const jars: LocalJar[] = []
  // One at a time: a hard disk asked for hundreds of files at once spends its time going from one to another.
  for (const name of names) {
    signal.throwIfAborted()
    const path = join(modsDir, name)
    const { size, mtimeMs } = await stat(path)
    const sha1 = hashes.peek(path, { size, mtimeMs }) ?? (await hashFile(path, 'sha1'))!
    hashes.remember(path, { size, mtimeMs }, sha1)
    jars.push({ name, path, sha1, size })
  }
  return jars
}

/** Counts only what has to be uploaded; files a previous try already sent pass at once. `preparing` goes on while the addresses are looked up: neither needs the other. */
async function uploadAll(jars: LocalJar[], preparing: Promise<PreparedExtras>, store: AssetStore, extrasCache: ExtrasCache, onProgress: ProgressListener, signal: AbortSignal) {
  const lookingUp = jars.length > 0 ? findModSources(jars.map((jar) => jar.sha1), signal) : new Map<string, ModSource>()
  const [extras, sources] = await Promise.all([preparing, lookingUp])
  // By content, since two workers would send the same file twice.
  const unlisted = new Map(jars.filter(({ sha1 }) => !sources.has(sha1)).map((jar) => [jar.sha1, jar]))
  const totalBytes = [...unlisted.values()].reduce((sum, jar) => sum + jar.size, extras.uploads.reduce((sum, { size }) => sum + size, 0))
  const progress: TransferProgress = { doneBytes: 0, totalBytes }
  const addSent = (size: number): void => {
    progress.doneBytes += size
    onProgress({ ...progress })
  }
  const upload = async ({ path, sha1, size }: LocalJar): Promise<string> => {
    const url = await store.put(`${sha1}.jar`, () => readFile(path))
    addSent(size)
    return url
  }
  onProgress({ ...progress })
  // ponytail: a client-only mod Modrinth does not know goes to the server too; read the jar's metadata if one crashes it.
  await runConcurrently([...unlisted.values()], async (jar) => void sources.set(jar.sha1, { url: await upload(jar), isClientOnly: false }), signal, UPLOAD_CONCURRENCY)
  const files = jars.map(({ name, sha1, size }): ModFile => ({ name, sha1, size, ...sources.get(sha1)! }))
  return { files, ...(await sendExtras(extras, store, extrasCache, addSent)) }
}

/** The jars and the settings of a game folder. Mods on Modrinth are listed by address; only the rest is uploaded to the group's storage. */
export async function publishContent({ repo, credentials, gameDir, skippedMods, current, jarHashesPath, extrasCache, onProgress, signal }: ContentRequest): Promise<Pick<ModPack, 'files'> & PackExtras> {
  const hashes = jarHashesPath ? await HashCache.load(jarHashesPath) : new HashCache()
  const jars = await readJars(gameDir, hashes, signal, skippedMods)
  signal.throwIfAborted()
  const store = await openGroupStorage(repo, credentials).openAssetStore(signal)
  const workDir = await makeWorkFolder('mods')
  try {
    const preparing = prepareExtras({ gameDir, access: { repo, credentials }, current, cache: extrasCache, hashes, workDir, signal })
    return await uploadAll(jars, preparing, store, extrasCache, onProgress, signal)
  } finally {
    if (jarHashesPath) await hashes.save(jarHashesPath)
    await rm(workDir, { recursive: true, force: true })
  }
}

export async function publishMods({ folder, loader, minecraftVersion, ...request }: PublishRequest): Promise<ModPack> {
  const gameDir = await findGameFolder(folder)
  const loaderVersion = (await readPackLoaderVersion(gameDir, loader)) ?? (await latestLoaderVersion(loader, minecraftVersion))
  const content = await publishContent({ ...request, gameDir })
  if (content.files.length === 0 && !request.skippedMods?.size) throw new Error(noModsMessage(gameDir))
  return { name: await packNameOf(gameDir), loader, loaderVersion, ...content }
}
