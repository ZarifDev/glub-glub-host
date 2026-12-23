import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { ModLoader, ModPack } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { downloadVerified, type ProgressListener } from '../setup/download-file'
import { pathExists, writeFileAtomic } from '../storage/stored-file'
import { forgeClientReady, generatedJarPath, type ForgeProfile } from './forge-client'
import { isWholeZip, readZipEntry } from './zip-entry'

const execFileAsync = promisify(execFile)

const FABRIC_API = 'https://meta.fabricmc.net/v2/versions'
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'
const FORGE_PROMOTIONS_URL = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'
const FORGE_INSTALL_FAILED_MESSAGE = 'Clique em OK no instalador do Forge'
const LOADER_NAMES: Record<ModLoader, string> = { forge: 'Forge', fabric: 'Fabric' }

export interface LoaderSetup {
  pack: ModPack
  minecraftVersion: string
  javaExecutable: string
  onProgress: ProgressListener
  signal: AbortSignal
}

const noLoaderMessage = (loader: ModLoader, minecraftVersion: string): string =>
  `${LOADER_NAMES[loader]} não existe para ${minecraftVersion}`

async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Download respondeu ${response.status}`)
  return response.text()
}

const fetchJson = async <T>(url: string, signal?: AbortSignal): Promise<T> => JSON.parse(await fetchText(url, signal)) as T

export async function latestLoaderVersion(loader: ModLoader, minecraftVersion: string): Promise<string> {
  let version: string | undefined
  if (loader === 'fabric') {
    const [latest] = await fetchJson<{ loader: { version: string } }[]>(`${FABRIC_API}/loader/${minecraftVersion}`)
    version = latest?.loader.version
  } else {
    const { promos } = await fetchJson<{ promos: Record<string, string> }>(FORGE_PROMOTIONS_URL)
    version = promos[`${minecraftVersion}-recommended`] ?? promos[`${minecraftVersion}-latest`]
  }
  if (!version) throw new Error(noLoaderMessage(loader, minecraftVersion))
  return version
}

export const loaderVersionId = (pack: ModPack, minecraftVersion: string): string =>
  pack.loader === 'forge' ? `${minecraftVersion}-forge-${pack.loaderVersion}` : `fabric-loader-${pack.loaderVersion}-${minecraftVersion}`

async function ensureForgeInstaller({ pack, minecraftVersion, onProgress, signal }: LoaderSetup): Promise<string> {
  const build = `${minecraftVersion}-${pack.loaderVersion}`
  const installer = join(getRuntimeDir(), `forge-${build}-installer.jar`)
  if (await pathExists(installer)) {
    try {
      const profile = await readZipEntry(installer, 'install_profile.json')
      const parsed = profile && JSON.parse(profile)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return installer
    } catch (error) {
      console.warn('Instalador do Forge ilegível, baixando novamente', error)
    }
  }
  const url = `${FORGE_MAVEN}/${build}/forge-${build}-installer.jar`
  const sha1 = (await fetchText(`${url}.sha1`, signal)).trim()
  await downloadVerified(url, installer, { algorithm: 'sha1', digest: sha1 }, onProgress, signal)
  return installer
}

/** What a launcher needs to know about a Forge build, read from its installer. */
export async function readForgeProfile(setup: LoaderSetup): Promise<{ versionJson: string; installProfileJson: string }> {
  const installer = await ensureForgeInstaller(setup)
  const versionJson = await readZipEntry(installer, 'version.json')
  const installProfileJson = await readZipEntry(installer, 'install_profile.json')
  if (!versionJson || !installProfileJson) throw new Error(noLoaderMessage(setup.pack.loader, setup.minecraftVersion))
  return { versionJson, installProfileJson }
}

async function runForgeInstaller(setup: LoaderSetup, javaExecutable: string, options: string[]): Promise<string | undefined> {
  const installer = await ensureForgeInstaller(setup)
  const log = installer + '.log'
  const hadLog = await pathExists(log)
  const run = { cwd: getRuntimeDir(), signal: setup.signal, maxBuffer: Infinity, windowsHide: options.length > 0 }
  await execFileAsync(javaExecutable, ['-jar', installer, ...options], run)
  return hadLog || dirname(log) !== run.cwd ? undefined : log
}

async function discardForgeLog(log: string | undefined): Promise<void> {
  if (log) await rm(log, { force: true }).catch((error) => console.warn('Log do Forge mantido', error))
}

async function ensureFabricServerJar({ pack, minecraftVersion, signal }: LoaderSetup): Promise<string> {
  const jar = join(getRuntimeDir(), `fabric-server-${minecraftVersion}-${pack.loaderVersion}.jar`)
  if (await pathExists(jar)) return jar
  const [installer] = await fetchJson<{ version: string }[]>(`${FABRIC_API}/installer`, signal)
  const response = await fetch(`${FABRIC_API}/loader/${minecraftVersion}/${pack.loaderVersion}/${installer.version}/server/jar`, { signal })
  if (!response.ok) throw new Error(noLoaderMessage(pack.loader, minecraftVersion))
  await writeFileAtomic(jar, Buffer.from(await response.arrayBuffer()))
  return jar
}

/** The arguments file is the first thing the installer writes and the patched server the last: one stopped halfway has only the first. */
async function hasForgeServer(setup: LoaderSetup, serverDir: string, argumentsFile: string): Promise<boolean> {
  if (!(await pathExists(join(serverDir, argumentsFile)))) return false
  const installer = await ensureForgeInstaller(setup).catch((error: unknown) => {
    if (setup.signal.aborted) throw error
    console.warn('Sem instalador para conferir o Forge do servidor', error)
    return undefined
  })
  const profile = installer && (await readZipEntry(installer, 'install_profile.json'))
  const patched = profile && (JSON.parse(profile) as ForgeProfile).data?.PATCHED?.server
  const jar = patched && generatedJarPath(serverDir, patched)
  return !jar || isWholeZip(jar)
}

/** The installer keeps the game's jar it finds, even one whose download was cut short, and then fails on it every time. */
async function discardCutServerJar(serverDir: string, minecraftVersion: string): Promise<void> {
  const jar = join(serverDir, 'libraries', 'net', 'minecraft', 'server', minecraftVersion, `server-${minecraftVersion}.jar`)
  if (!(await isWholeZip(jar))) await rm(jar, { force: true })
}

/** The arguments that start the modded server from inside its folder, installing it the first time. */
export async function ensureServerLoader(setup: LoaderSetup, serverDir: string, onInstall: () => void): Promise<string[]> {
  const { pack, minecraftVersion } = setup
  if (pack.loader === 'fabric') return ['-jar', await ensureFabricServerJar(setup)]
  const argumentsFile = `libraries/net/minecraftforge/forge/${minecraftVersion}-${pack.loaderVersion}/win_args.txt`
  if (!(await hasForgeServer(setup, serverDir, argumentsFile))) {
    await ensureForgeInstaller(setup)
    await discardCutServerJar(serverDir, minecraftVersion)
    onInstall()
    const log = await runForgeInstaller(setup, setup.javaExecutable, ['--installServer', serverDir])
    if (await hasForgeServer(setup, serverDir, argumentsFile)) await discardForgeLog(log)
  }
  return [`@${argumentsFile}`]
}

async function hasForgeClient(setup: LoaderSetup, root: string, launcher: 'official' | 'curseforge'): Promise<boolean> {
  const id = loaderVersionId(setup.pack, setup.minecraftVersion)
  if (!(await forgeClientReady(root, id))) return false
  const installer = await ensureForgeInstaller(setup).catch((error: unknown) => {
    if (setup.signal.aborted || launcher === 'curseforge') throw error
    console.warn('Sem instalador para conferir o Forge já instalado', error)
    return undefined
  })
  if (!installer) return true
  const profile = await readZipEntry(installer, 'install_profile.json')
  if (!profile) throw new Error('Perfil de instalação do Forge não encontrado')
  return forgeClientReady(root, id, JSON.parse(profile))
}

/** For a launcher folder the player does not choose in Forge's window, so it never opens one. */
export async function installForgeSilently(setup: LoaderSetup, minecraftDir: string, findJava: () => Promise<string>): Promise<void> {
  if (await hasForgeClient(setup, minecraftDir, 'curseforge')) return
  // The installer refuses a folder where no launcher ever ran.
  const profiles = join(minecraftDir, 'launcher_profiles.json')
  if (!(await pathExists(profiles))) await writeFileAtomic(profiles, '{"profiles":{}}')
  const log = await runForgeInstaller(setup, await findJava(), ['--installClient', minecraftDir])
  if (!(await hasForgeClient(setup, minecraftDir, 'curseforge'))) throw new Error(FORGE_INSTALL_FAILED_MESSAGE)
  await discardForgeLog(log)
}

/** Puts the loader in the official launcher's folder. */
export async function installClientLoader(setup: LoaderSetup, minecraftDir: string): Promise<void> {
  const { pack, minecraftVersion, signal } = setup
  const versionId = loaderVersionId(pack, minecraftVersion)
  const versionFile = join(minecraftDir, 'versions', versionId, `${versionId}.json`)
  if (pack.loader === 'fabric') {
    if (await pathExists(versionFile)) return
    return writeFileAtomic(versionFile, await fetchText(`${FABRIC_API}/loader/${minecraftVersion}/${pack.loaderVersion}/profile/json`, signal))
  }
  if (await hasForgeClient(setup, minecraftDir, 'official')) return
  let log: string | undefined
  try {
    log = await runForgeInstaller(setup, setup.javaExecutable, ['--installClient', minecraftDir])
  } catch (error) {
    if (signal.aborted) throw error
    console.warn('Forge não instalado sem janela', error)
  }
  if (await hasForgeClient(setup, minecraftDir, 'official')) return discardForgeLog(log)
  // javaw shows the installer window without a console behind it.
  const interactiveLog = await runForgeInstaller(setup, join(dirname(setup.javaExecutable), 'javaw.exe'), [])
  if (!(await hasForgeClient(setup, minecraftDir, 'official'))) throw new Error(FORGE_INSTALL_FAILED_MESSAGE)
  await discardForgeLog(interactiveLog ?? log)
}
