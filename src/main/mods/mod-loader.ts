import { execFile } from 'node:child_process'
import { readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { ModPack } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { downloadVerified, type ProgressListener } from '../setup/download-file'
import { pathExists, writeFileAtomic } from '../storage/stored-file'
import { forgeClientReady, generatedJarPath, type ForgeProfile } from './forge-client'
import { fetchJson, fetchText, hasInstaller, installerPlace, loaderVersionId, noLoaderMessage, PROFILE_APIS } from './loader-releases'
import { isWholeZip, readZipEntry } from './zip-entry'

const execFileAsync = promisify(execFile)

// Quilt's installer writes them.
const QUILT_LAUNCHER_FILE = 'quilt-server-launch.jar'
const QUILT_GAME_FILE = 'server.jar'
const FORGE_INSTALL_FAILED_MESSAGE = 'Clique em OK no instalador que abriu'
export interface LoaderSetup {
  pack: ModPack
  minecraftVersion: string
  javaExecutable: string
  onProgress: ProgressListener
  signal: AbortSignal
}

async function ensureForgeInstaller({ pack, minecraftVersion, onProgress, signal }: LoaderSetup): Promise<string> {
  const installer = join(getRuntimeDir(), `${pack.loader}-${minecraftVersion}-${pack.loaderVersion}-installer.jar`)
  if (await pathExists(installer)) {
    try {
      const profile = await readZipEntry(installer, 'install_profile.json')
      const parsed = profile && JSON.parse(profile)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return installer
    } catch (error) {
      console.warn('Instalador do Forge ilegível, baixando novamente', error)
    }
  }
  const { url } = installerPlace(pack, minecraftVersion)
  const sha1 = (await fetchText(`${url}.sha1`, signal)).trim()
  await downloadVerified(url, installer, { algorithm: 'sha1', digest: sha1 }, onProgress, signal)
  return installer
}

const readProfile = (loader: 'fabric' | 'quilt', loaderVersion: string, minecraftVersion: string, signal: AbortSignal): Promise<string> =>
  fetchText(`${PROFILE_APIS[loader]}/loader/${minecraftVersion}/${loaderVersion}/profile/json`, signal)

/** What a launcher needs to know about a build. Only the ones with an installer have steps to take. */
export async function readLoaderProfile(setup: LoaderSetup): Promise<{ versionJson: string; installProfileJson?: string }> {
  const { loader, loaderVersion } = setup.pack
  if (!hasInstaller(loader)) return { versionJson: await readProfile(loader, loaderVersion, setup.minecraftVersion, setup.signal) }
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
  const [installer] = await fetchJson<{ version: string }[]>(`${PROFILE_APIS.fabric}/installer`, signal)
  const response = await fetch(`${PROFILE_APIS.fabric}/loader/${minecraftVersion}/${pack.loaderVersion}/${installer.version}/server/jar`, { signal })
  if (!response.ok) throw new Error(noLoaderMessage(pack.loader, minecraftVersion))
  await writeFileAtomic(jar, Buffer.from(await response.arrayBuffer()))
  return jar
}

/** Quilt has no server to download, only the program that makes one. Answers the arguments that start it. */
async function ensureQuiltServer({ pack, minecraftVersion, javaExecutable, onProgress, signal }: LoaderSetup, onInstall: () => void): Promise<string[]> {
  const dir = join(getRuntimeDir(), `quilt-server-${minecraftVersion}-${pack.loaderVersion}`)
  const launch = [`-Dloader.gameJarPath=${join(dir, QUILT_GAME_FILE)}`, '-jar', join(dir, QUILT_LAUNCHER_FILE)]
  const isWhole = async (): Promise<boolean> => (await isWholeZip(join(dir, QUILT_GAME_FILE))) && (await isWholeZip(join(dir, QUILT_LAUNCHER_FILE)))
  if (await isWhole()) return launch
  const [newest] = await fetchJson<{ url: string; hashes: { sha1: string } }[]>(`${PROFILE_APIS.quilt}/installer`, signal)
  const installer = join(getRuntimeDir(), 'quilt-installer.jar')
  await downloadVerified(newest.url, installer, { algorithm: 'sha1', digest: newest.hashes.sha1 }, onProgress, signal)
  onInstall()
  const options = ['install', 'server', minecraftVersion, pack.loaderVersion, `--install-dir=${dir}`, '--download-server']
  await execFileAsync(javaExecutable, ['-jar', installer, ...options], { cwd: getRuntimeDir(), signal, maxBuffer: Infinity, windowsHide: true })
  if (!(await isWhole())) throw new Error(noLoaderMessage(pack.loader, minecraftVersion))
  return launch
}

/** Before Minecraft 1.17 Forge left a jar to start instead of a file of arguments. */
async function findOldForgeServer(serverDir: string, build: string): Promise<string | undefined> {
  // Up to the dot or the dash, as one build may be the start of another, such as 36.2.3 and 36.2.39.
  const jars = (await readdir(serverDir)).filter((name) => (name === `forge-${build}.jar` || name.startsWith(`forge-${build}-`)) && name.endsWith('.jar') && !name.includes('installer'))
  return jars[0]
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
  if (pack.loader === 'quilt') return ensureQuiltServer(setup, onInstall)
  const { libraryFolder, build } = installerPlace(pack, minecraftVersion)
  const argumentsFile = `${libraryFolder}/win_args.txt`
  const oldServer = await findOldForgeServer(serverDir, build)
  if (oldServer && (await isWholeZip(join(serverDir, oldServer)))) return ['-jar', oldServer]
  if (!(await hasForgeServer(setup, serverDir, argumentsFile))) {
    await ensureForgeInstaller(setup)
    await discardCutServerJar(serverDir, minecraftVersion)
    onInstall()
    const log = await runForgeInstaller(setup, setup.javaExecutable, ['--installServer', serverDir])
    const jar = await findOldForgeServer(serverDir, build)
    if (jar) return ['-jar', jar]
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
  if (!hasInstaller(pack.loader)) {
    if (await pathExists(versionFile)) return
    return writeFileAtomic(versionFile, await readProfile(pack.loader, pack.loaderVersion, minecraftVersion, signal))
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
