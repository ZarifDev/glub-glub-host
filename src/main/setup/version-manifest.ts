const VERSION_MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
const LEGACY_JAVA_MAJOR_VERSION = 8

export interface VersionManifest {
  latest: { release: string }
  versions: { id: string; url: string }[]
}

export interface VersionDetails {
  downloads: { server?: { url: string; sha1: string } }
  javaVersion?: { majorVersion: number }
}

export interface ServerRelease {
  serverUrl: string
  sha1: string
  javaMajorVersion: number
}

export function findVersionUrl(manifest: VersionManifest, minecraftVersion: string): string {
  const entry = manifest.versions.find((version) => version.id === minecraftVersion)
  if (!entry) throw new Error(`Versão ${minecraftVersion} não existe no Minecraft`)
  return entry.url
}

export function parseServerRelease(details: VersionDetails, minecraftVersion: string): ServerRelease {
  const server = details.downloads.server
  if (!server) throw new Error(`A versão ${minecraftVersion} não tem servidor para baixar`)
  return {
    serverUrl: server.url,
    sha1: server.sha1,
    javaMajorVersion: details.javaVersion?.majorVersion ?? LEGACY_JAVA_MAJOR_VERSION
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Falha ao consultar a Mojang (${response.status})`)
  return (await response.json()) as T
}

export async function fetchLatestRelease(): Promise<string> {
  const manifest = await fetchJson<VersionManifest>(VERSION_MANIFEST_URL)
  return manifest.latest.release
}

export async function fetchServerRelease(minecraftVersion: string): Promise<ServerRelease> {
  const manifest = await fetchJson<VersionManifest>(VERSION_MANIFEST_URL)
  const details = await fetchJson<VersionDetails>(findVersionUrl(manifest, minecraftVersion))
  return parseServerRelease(details, minecraftVersion)
}
