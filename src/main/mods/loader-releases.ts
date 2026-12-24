import type { ModLoader } from '../../shared/contract'
import { LOADER_NAMES } from '../../shared/mod-loaders'

const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'
const FORGE_PROMOTIONS_URL = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'
const NEOFORGE_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged'
const NEOFORGE_RELEASES = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged'
// Its first game came out as a build of Forge, and kept Forge's names for everything.
const NEOFORGE_FIRST_GAME = '1.20.1'

/** Fabric and Quilt answer the same questions, each at its own address. */
export const PROFILE_APIS = { fabric: 'https://meta.fabricmc.net/v2/versions', quilt: 'https://meta.quiltmc.org/v3/versions' }

export interface LoaderBuild {
  loader: ModLoader
  loaderVersion: string
}

export const noLoaderMessage = (loader: ModLoader, minecraftVersion: string): string => `${LOADER_NAMES[loader]} não existe para ${minecraftVersion}`

export async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Download respondeu ${response.status}`)
  return response.text()
}

export const fetchJson = async <T>(url: string, signal?: AbortSignal): Promise<T> => JSON.parse(await fetchText(url, signal)) as T

/** Forge and its descendant come as an installer that patches the game. */
export const hasInstaller = (loader: ModLoader): loader is 'forge' | 'neoforge' => loader === 'forge' || loader === 'neoforge'

const isNamedAsForge = (loader: ModLoader, minecraftVersion: string): boolean => loader === 'forge' || minecraftVersion === NEOFORGE_FIRST_GAME

/** A finished release before any beta, and the highest of them. */
export function newestOf(versions: string[]): string | undefined {
  const finished = versions.filter((version) => !version.includes('-'))
  return (finished.length > 0 ? finished : versions).sort((one, other) => other.localeCompare(one, 'en', { numeric: true }))[0]
}

/** NeoForge counts from the game's version without its first 1, such as 21.1.200 for 1.21.1 and 26.1.0.5 for 26.1. */
function neoForgePrefix(minecraftVersion: string): string {
  const [first, second = '0', third = '0'] = minecraftVersion.split('.')
  return first === '1' ? `${second}.${third}.` : `${first}.${second}.${third}.`
}

async function newestNeoForge(minecraftVersion: string): Promise<string | undefined> {
  const isFirst = isNamedAsForge('neoforge', minecraftVersion)
  const prefix = isFirst ? `${minecraftVersion}-` : neoForgePrefix(minecraftVersion)
  const { versions } = await fetchJson<{ versions: string[] }>(`${NEOFORGE_RELEASES}/${isFirst ? 'forge' : 'neoforge'}`)
  return newestOf(versions.filter((version) => version.startsWith(prefix)).map((version) => (isFirst ? version.slice(prefix.length) : version)))
}

async function newestForge(minecraftVersion: string): Promise<string | undefined> {
  const { promos } = await fetchJson<{ promos: Record<string, string> }>(FORGE_PROMOTIONS_URL)
  return promos[`${minecraftVersion}-recommended`] ?? promos[`${minecraftVersion}-latest`]
}

async function newestProfiled(loader: 'fabric' | 'quilt', minecraftVersion: string): Promise<string | undefined> {
  const releases = await fetchJson<{ loader: { version: string } }[]>(`${PROFILE_APIS[loader]}/loader/${minecraftVersion}`)
  return newestOf(releases.map((release) => release.loader.version))
}

export async function latestLoaderVersion(loader: ModLoader, minecraftVersion: string): Promise<string> {
  const version = loader === 'forge' ? await newestForge(minecraftVersion) : loader === 'neoforge' ? await newestNeoForge(minecraftVersion) : await newestProfiled(loader, minecraftVersion)
  if (!version) throw new Error(noLoaderMessage(loader, minecraftVersion))
  return version
}

/** The name the launchers know this build by. */
export function loaderVersionId({ loader, loaderVersion }: LoaderBuild, minecraftVersion: string): string {
  if (!hasInstaller(loader)) return `${loader}-loader-${loaderVersion}-${minecraftVersion}`
  return isNamedAsForge(loader, minecraftVersion) ? `${minecraftVersion}-forge-${loaderVersion}` : `neoforge-${loaderVersion}`
}

/** Where the build is, both in its site and in the libraries of whoever installs it. */
export function installerPlace({ loader, loaderVersion }: LoaderBuild, minecraftVersion: string): { url: string; libraryFolder: string; build: string } {
  const isAsForge = isNamedAsForge(loader, minecraftVersion)
  const artifact = isAsForge ? 'forge' : 'neoforge'
  const build = isAsForge ? `${minecraftVersion}-${loaderVersion}` : loaderVersion
  const site = loader === 'forge' ? FORGE_MAVEN : `${NEOFORGE_MAVEN}/${artifact}`
  return {
    url: `${site}/${build}/${artifact}-${build}-installer.jar`,
    libraryFolder: `libraries/net/${loader === 'forge' ? 'minecraftforge' : 'neoforged'}/${artifact}/${build}`,
    build
  }
}
