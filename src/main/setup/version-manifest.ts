import { join } from 'node:path'
import { RecoverableError } from '../../shared/describe-error'
import { getRuntimeDir } from '../app/app-paths'
import { writeJsonAtomic, readOwnJson } from '../storage/stored-file'

const VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const MANIFEST_CACHE_FILE = 'version-manifest.json'
const MANIFEST_TIMEOUT_MS = 10_000
const RELEASE_TYPE = 'release'
const LEGACY_JAVA_MAJOR_VERSION = 8
const MOJANG_OFFLINE_MESSAGE = 'Sem conexão com a Mojang'
const INVALID_VERSION_MESSAGE = 'Versão inválida no servidor'

export interface VersionManifest {
  versions: { id: string; type: string; url: string }[]
}

export interface VersionDetails {
  downloads: { server?: { url: string; sha1: string }; client?: { url: string; size: number }; client_mappings?: { url: string } }
  javaVersion?: { majorVersion: number }
}

export interface ServerRelease {
  serverUrl: string
  sha1: string
  javaMajorVersion: number
}

/** Versions come from the group's settings and end up in paths and in what Java is told to run. */
export const isSafeVersion = (version: string): boolean => /^\d[\w.+-]*$/.test(version)

export function assertSafeVersion(version: string): void {
  if (!isSafeVersion(version)) throw new Error(INVALID_VERSION_MESSAGE)
}

export const listReleases = (manifest: VersionManifest): string[] =>
  manifest.versions.filter((version) => version.type === RELEASE_TYPE).map((version) => version.id)

export function findVersionUrl(manifest: VersionManifest, minecraftVersion: string): string {
  const entry = manifest.versions.find((version) => version.id === minecraftVersion)
  if (!entry) throw new Error(`Versão ${minecraftVersion} não existe`)
  return entry.url
}

export function parseServerRelease(details: VersionDetails, minecraftVersion: string): ServerRelease {
  const server = details.downloads.server
  if (!server) throw new Error(`A versão ${minecraftVersion} não tem servidor`)
  return {
    serverUrl: server.url,
    sha1: server.sha1,
    javaMajorVersion: details.javaVersion?.majorVersion ?? LEGACY_JAVA_MAJOR_VERSION
  }
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Mojang respondeu ${response.status}`)
  return (await response.json()) as T
}

/** Falls back to the last manifest on disk so playing and creating groups work offline. */
async function loadVersionManifest(): Promise<VersionManifest> {
  const cachePath = join(getRuntimeDir(), MANIFEST_CACHE_FILE)
  try {
    const manifest = await fetchJson<VersionManifest>(VERSION_MANIFEST_URL, AbortSignal.timeout(MANIFEST_TIMEOUT_MS))
    await writeJsonAtomic(cachePath, manifest)
    return manifest
  } catch (error) {
    const cached = await readOwnJson<VersionManifest>(cachePath)
    if (!cached) throw new RecoverableError(MOJANG_OFFLINE_MESSAGE, 'retry', { cause: error })
    console.warn('Lista de versões do cache', error)
    return cached
  }
}

export async function listMinecraftVersions(): Promise<string[]> {
  return listReleases(await loadVersionManifest())
}

export async function fetchVersionDetails(minecraftVersion: string, signal: AbortSignal): Promise<VersionDetails> {
  return fetchJson<VersionDetails>(findVersionUrl(await loadVersionManifest(), minecraftVersion), signal)
}

export async function fetchServerRelease(minecraftVersion: string, signal: AbortSignal): Promise<ServerRelease> {
  return parseServerRelease(await fetchVersionDetails(minecraftVersion, signal), minecraftVersion)
}
