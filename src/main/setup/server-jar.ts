import { join } from 'node:path'
import type { GroupSettings, RuntimePaths, TransferProgress } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { copyModsToServer } from '../mods/install-mods'
import { ensureServerLoader } from '../mods/mod-loader'
import { writeJsonAtomic, readJsonIfExists, readOwnJson } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { downloadVerified, hashFile, type ProgressListener } from './download-file'
import { ensureJava } from './java-runtime'
import { addRelayMod } from './relay-mod'
import { isAutoSwitchOn } from '../../shared/initial-states'
import { assertSafeVersion, fetchServerRelease, type ServerRelease } from './version-manifest'

const DOWNLOADING_SERVER_MESSAGE = 'Baixando o servidor'
const DOWNLOADING_JAVA_MESSAGE = 'Baixando o Java'
const COPYING_MODS_MESSAGE = 'Preparando os mods'
const INSTALLING_LOADER_MESSAGE = 'Instalando o que os mods pedem'
const RELEASE_RECORD_SUFFIX = '.release.json'

/** No progress means a step with nothing to measure. */
type RuntimeProgressListener = (progress: TransferProgress | undefined, message: string) => void

interface ServerJar {
  serverJar: string
  javaMajorVersion: number
}

const serverJarPath = (minecraftVersion: string): string => join(getRuntimeDir(), `server-${minecraftVersion}.jar`)

/** A published release never changes, so it is asked of Mojang once and kept beside the jar. */
export async function cachedJavaMajor(minecraftVersion: string): Promise<number | undefined> {
  const record = await readJsonIfExists<ServerRelease>(serverJarPath(minecraftVersion) + RELEASE_RECORD_SUFFIX)
  return record?.javaMajorVersion
}

async function readServerRelease(minecraftVersion: string, signal: AbortSignal): Promise<ServerRelease> {
  const recordPath = serverJarPath(minecraftVersion) + RELEASE_RECORD_SUFFIX
  const recorded = await readOwnJson<ServerRelease>(recordPath)
  if (recorded) return recorded
  const release = await fetchServerRelease(minecraftVersion, signal)
  await writeJsonAtomic(recordPath, release)
  return release
}

async function ensureServerJar(minecraftVersion: string, onProgress: ProgressListener, signal: AbortSignal): Promise<ServerJar> {
  const serverJar = serverJarPath(minecraftVersion)
  const { serverUrl, sha1, javaMajorVersion } = await readServerRelease(minecraftVersion, signal)
  if ((await hashFile(serverJar, 'sha1')) !== sha1) {
    await downloadVerified(serverUrl, serverJar, { algorithm: 'sha1', digest: sha1 }, onProgress, signal)
  }
  return { serverJar, javaMajorVersion }
}

export async function ensureRuntime(
  { minecraftVersion, mods, serverOptions }: GroupSettings,
  serverDir: string,
  onProgress: RuntimeProgressListener,
  signal: AbortSignal
): Promise<RuntimePaths> {
  assertSafeVersion(minecraftVersion)
  const onJava: ProgressListener = (progress) => onProgress(progress, DOWNLOADING_JAVA_MESSAGE)
  const onServer: ProgressListener = (progress) => onProgress(progress, DOWNLOADING_SERVER_MESSAGE)
  if (!mods) {
    const { serverJar, javaMajorVersion } = await ensureServerJar(minecraftVersion, onServer, signal)
    return { javaExecutable: await ensureJava(javaMajorVersion, onJava, signal), launchArgs: ['-jar', serverJar] }
  }
  const { javaMajorVersion } = await readServerRelease(minecraftVersion, signal)
  const javaExecutable = await ensureJava(javaMajorVersion, onJava, signal)
  onProgress(undefined, COPYING_MODS_MESSAGE)
  await copyModsToServer(mods, syncPathsFor(serverDir).game, serverDir, signal)
  // The relay is only a spare route: without it the server still opens on Radmin.
  if (isAutoSwitchOn(serverOptions)) {
    await addRelayMod(mods, minecraftVersion, serverDir, onServer, signal).catch((error: unknown) => {
      if (signal.aborted) throw error
      console.warn('Rota reserva indisponível', error)
    })
  }
  const setup = { pack: mods, minecraftVersion, javaExecutable, onProgress: onServer, signal }
  const onInstall = () => onProgress(undefined, INSTALLING_LOADER_MESSAGE)
  return { javaExecutable, launchArgs: await ensureServerLoader(setup, serverDir, onInstall) }
}
