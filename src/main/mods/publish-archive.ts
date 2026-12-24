import { createHash } from 'node:crypto'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { makeWorkFolder } from '../storage/work-folder'
import { basename, join } from 'node:path'
import type { ModFile, ModPack, StoredRepo } from '../../shared/contract'
import { withoutModSuffix } from '../../shared/pack-file'
import { listFolders } from '../launcher/game-folders'
import type { ProgressListener } from '../setup/download-file'
import type { StorageCredentials } from '../group-storage/open-group-storage'
import { runConcurrently } from '../storage/run-concurrently'
import { pathExists, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { findLatestRelease, MANIFEST_FILE, modDownloadUrl, modFileName, OVERRIDES_FOLDER, packArchiveUrl, readManifest, type PackManifest, type PackRelease } from './curseforge-pack'
import { findModSources, type ModSource } from './modrinth'
import { unzipInto } from './pack-archive'
import type { ExtrasCache } from './extras-cache'
import { MODRINTH_INDEX_FILE, parseModrinthIndex, unpackModrinth } from './modrinth-pack'
import { MODS_FOLDER } from './pack-folders'
import { detectPackLoader } from './pack-loader-version'
import { readPackTarget } from './pack-target'
import { publishContent, publishMods } from './publish-mods'

const MOD_DOWNLOAD_ATTEMPTS = 3
// Such as a zip of an instance, with the game folder inside it.
const MAX_PACKED_DEPTH = 3
const NOT_A_PACK_MESSAGE = 'Não achei mods nesse arquivo'
const mismatchMessage = (packVersion: string, groupVersion: string): string => `O pack é do Minecraft ${packVersion} e o servidor usa ${groupVersion}`

export interface ArchiveRequest {
  repo: StoredRepo
  credentials: StorageCredentials
  minecraftVersion: string
  /** Remembers each mod's digest, so a new pack version only downloads what it added. */
  digestCachePath: string
  extrasCache: ExtrasCache
  /** What the group has now. */
  current?: ModPack
  onProgress: ProgressListener
  signal: AbortSignal
}

export interface CurseForgeRequest extends ArchiveRequest {
  slug: string
}

export interface PublishedPack {
  pack: ModPack
  release: PackRelease
}

interface ModDigest {
  sha1: string
  size: number
}

type DigestCache = Record<string, ModDigest>

async function readDigestCache(path: string): Promise<DigestCache> {
  try {
    return (await readOwnJson<DigestCache>(path)) ?? {}
  } catch (error) {
    console.warn('Lista de mods guardada ilegível, refazendo', error)
    return {}
  }
}

async function digestOf(url: string, signal: AbortSignal): Promise<ModDigest> {
  let lastError: unknown
  for (let attempt = 1; attempt <= MOD_DOWNLOAD_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(`Download respondeu ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      return { sha1: createHash('sha1').update(bytes).digest('hex'), size: bytes.length }
    } catch (error) {
      signal.throwIfAborted()
      lastError = error
    }
  }
  throw new Error(`Mod não baixado: ${url}`, { cause: lastError })
}

async function readDigests(manifest: PackManifest, cachePath: string, signal: AbortSignal): Promise<Map<string, ModDigest>> {
  const cache = await readDigestCache(cachePath)
  const keyOf = (mod: PackManifest['mods'][number]): string => `${mod.projectId}:${mod.fileId}`
  const missing = manifest.mods.filter((mod) => cache[keyOf(mod)] === undefined)
  try {
    await runConcurrently(
      missing,
      async (mod, abort) => {
        cache[keyOf(mod)] = await digestOf(modDownloadUrl(mod.projectId, mod.fileId), abort)
      },
      signal
    )
  } finally {
    await writeJsonAtomic(cachePath, cache)
  }
  return new Map(manifest.mods.map((mod) => [keyOf(mod), cache[keyOf(mod)]]))
}

async function listFiles(manifest: PackManifest, digests: Map<string, ModDigest>): Promise<ModFile[]> {
  const entries = manifest.mods.map((mod) => ({ mod, digest: digests.get(`${mod.projectId}:${mod.fileId}`)! }))
  const modrinth = await findModSources(entries.map(({ digest }) => digest.sha1)).catch((error: unknown) => {
    console.warn('Modrinth não respondeu, usando só o CurseForge', error)
    return new Map<string, ModSource>()
  })
  return entries.map(({ mod, digest }) => {
    // A client-only mod missing from Modrinth still reaches the server; the jar's own metadata filters it when the server opens.
    const source = modrinth.get(digest.sha1) ?? { url: modDownloadUrl(mod.projectId, mod.fileId), isClientOnly: false }
    return { name: modFileName(mod.projectId, mod.fileId), sha1: digest.sha1, size: digest.size, ...source }
  })
}

async function downloadPackArchive(url: string, destination: string, signal: AbortSignal): Promise<void> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Pack não baixado (${response.status})`)
  await writeFile(destination, Buffer.from(await response.arrayBuffer()))
}

/** A folder with a modpack in it, wherever it sits in the zip: a launcher's export, or one zipped by hand. */
async function findPackedGame(root: string): Promise<string | undefined> {
  let level = [root]
  for (let depth = 0; depth <= MAX_PACKED_DEPTH; depth++) {
    for (const folder of level) if (await pathExists(join(folder, MODS_FOLDER))) return folder
    level = (await Promise.all(level.map(listFolders))).flat()
  }
  return undefined
}

function assertVersion(ofPack: string | undefined, ofGroup: string): void {
  if (ofPack && ofPack !== ofGroup) throw new Error(mismatchMessage(ofPack, ofGroup))
}

/** Any modpack in one file: CurseForge's, Modrinth's, or simply a game folder zipped. */
export async function publishPackArchive(archive: string, request: ArchiveRequest): Promise<ModPack> {
  const { repo, credentials, minecraftVersion, current, digestCachePath, extrasCache, onProgress, signal } = request
  const workDir = await makeWorkFolder('pack')
  const contentOf = (gameDir: string) => publishContent({ repo, credentials, gameDir, current, extrasCache, onProgress, signal })
  try {
    const extracted = join(workDir, 'pack')
    await unzipInto(archive, extracted)
    if (await pathExists(join(extracted, MANIFEST_FILE))) {
      const manifest = await readManifest(extracted)
      assertVersion(manifest.minecraftVersion, minecraftVersion)
      const mods = await listFiles(manifest, await readDigests(manifest, digestCachePath, signal))
      // Some packs carry jars of their own among the settings.
      const { files, ...extras } = await contentOf(join(extracted, OVERRIDES_FOLDER))
      const name = [manifest.name, manifest.version].filter(Boolean).join(' ') || withoutModSuffix(basename(archive))
      return { name, loader: manifest.loader, loaderVersion: manifest.loaderVersion, files: [...mods, ...files], ...extras }
    }
    if (await pathExists(join(extracted, MODRINTH_INDEX_FILE))) {
      const index = parseModrinthIndex(await readFile(join(extracted, MODRINTH_INDEX_FILE), 'utf8'))
      assertVersion(index.minecraftVersion, minecraftVersion)
      const { mods, gameDir } = await unpackModrinth(index, extracted, signal)
      const { files, ...extras } = await contentOf(gameDir)
      return { ...index.pack, name: index.pack.name ?? withoutModSuffix(basename(archive)), files: [...mods, ...files], ...extras }
    }
    const gameDir = await findPackedGame(extracted)
    if (!gameDir) throw new Error(NOT_A_PACK_MESSAGE)
    const target = await readPackTarget(gameDir)
    assertVersion(target.minecraftVersion, minecraftVersion)
    const loader = target.loader ?? (await detectPackLoader(gameDir))
    const pack = await publishMods({ repo, credentials, folder: gameDir, current, loader, minecraftVersion, extrasCache, onProgress, signal })
    return { ...pack, name: withoutModSuffix(basename(archive)) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** The pack's own page is the source. */
export async function publishCurseForgePack(request: CurseForgeRequest): Promise<PublishedPack> {
  const release = await findLatestRelease(request.slug, request.signal)
  const workDir = await makeWorkFolder('download')
  try {
    const archive = join(workDir, release.fileName)
    await downloadPackArchive(packArchiveUrl(release), archive, request.signal)
    return { release, pack: await publishPackArchive(archive, request) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}
