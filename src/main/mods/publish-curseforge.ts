import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { ModFile, ModPack, WorldRepo } from '../../shared/contract'
import type { GitHubCredentials } from '../github/client'
import { openReleaseStore } from '../github/release-assets'
import { runConcurrently } from '../storage/run-concurrently'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { findLatestRelease, modDownloadUrl, modFileName, OVERRIDES_FOLDER, packArchiveUrl, readManifest, type PackManifest, type PackRelease } from './curseforge-pack'
import { findModSources, type ModSource } from './modrinth'
import { unzipInto } from './pack-archive'
import { MODS_RELEASE_TAG, zipExtras } from './publish-mods'

const MOD_DOWNLOAD_ATTEMPTS = 3
const mismatchMessage = (packVersion: string, groupVersion: string): string => `O pack é do Minecraft ${packVersion} e o grupo usa ${groupVersion}`

export interface ArchiveRequest {
  repo: WorldRepo
  credentials: GitHubCredentials
  minecraftVersion: string
  /** Remembers each mod's digest, so a new pack version only downloads what it added. */
  digestCachePath: string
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
    return (await readJsonIfExists<DigestCache>(path)) ?? {}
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

/** Mods are listed by the address they come from, and only the pack's settings are uploaded. */
export async function publishPackArchive(archive: string, request: ArchiveRequest): Promise<ModPack> {
  const { repo, credentials, minecraftVersion, digestCachePath, signal } = request
  const workDir = await mkdtemp(join(tmpdir(), 'glub-glub-curseforge-'))
  try {
    const extracted = join(workDir, 'pack')
    await unzipInto(archive, extracted)
    const manifest = await readManifest(extracted)
    if (manifest.minecraftVersion !== minecraftVersion) throw new Error(mismatchMessage(manifest.minecraftVersion, minecraftVersion))
    const files = await listFiles(manifest, await readDigests(manifest, digestCachePath, signal))
    const extras = await zipExtras(join(extracted, OVERRIDES_FOLDER), workDir)
    const store = await openReleaseStore(repo, credentials, MODS_RELEASE_TAG)
    const uploaded = extras && { sha1: extras.sha1, size: extras.size, url: await store.put(`${extras.sha1}.zip`, () => readFile(extras.path)) }
    const name = [manifest.name, manifest.version].filter(Boolean).join(' ') || basename(archive, '.zip')
    return { name, loader: manifest.loader, loaderVersion: manifest.loaderVersion, files, extras: uploaded }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** The pack's own page is the source. */
export async function publishCurseForgePack(request: CurseForgeRequest): Promise<PublishedPack> {
  const release = await findLatestRelease(request.slug, request.signal)
  const workDir = await mkdtemp(join(tmpdir(), 'glub-glub-download-'))
  try {
    const archive = join(workDir, release.fileName)
    await downloadPackArchive(packArchiveUrl(release), archive, request.signal)
    return { release, pack: await publishPackArchive(archive, request) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}
