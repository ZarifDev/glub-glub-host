import { join } from 'node:path'
import type { RuntimePaths, TransferProgress } from '../../shared/contract'
import { getRuntimeDir } from '../app/app-paths'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { downloadVerified, hashFile, type ProgressListener } from './download-file'
import { ensureJava } from './java-runtime'
import { fetchServerRelease, type ServerRelease } from './version-manifest'

const DOWNLOADING_SERVER_MESSAGE = 'Baixando o servidor'
const DOWNLOADING_JAVA_MESSAGE = 'Baixando o Java'
const RELEASE_RECORD_SUFFIX = '.release.json'

type RuntimeProgressListener = (progress: TransferProgress, message: string) => void

interface ServerJar {
  serverJar: string
  javaMajorVersion: number
}

/** The release record beside the jar keeps its sha1, so a verified jar starts without asking Mojang. */
async function ensureServerJar(minecraftVersion: string, onProgress: ProgressListener, signal: AbortSignal): Promise<ServerJar> {
  const serverJar = join(getRuntimeDir(), `server-${minecraftVersion}.jar`)
  const recordPath = serverJar + RELEASE_RECORD_SUFFIX
  const recorded = await readJsonIfExists<ServerRelease>(recordPath)
  if (recorded && (await hashFile(serverJar, 'sha1')) === recorded.sha1) {
    return { serverJar, javaMajorVersion: recorded.javaMajorVersion }
  }
  const release = recorded ?? (await fetchServerRelease(minecraftVersion, signal))
  await downloadVerified(release.serverUrl, serverJar, { algorithm: 'sha1', digest: release.sha1 }, onProgress, signal)
  await writeJsonAtomic(recordPath, release)
  return { serverJar, javaMajorVersion: release.javaMajorVersion }
}

export async function ensureRuntime(
  minecraftVersion: string,
  onProgress: RuntimeProgressListener,
  signal: AbortSignal
): Promise<RuntimePaths> {
  const { serverJar, javaMajorVersion } = await ensureServerJar(
    minecraftVersion,
    (progress) => onProgress(progress, DOWNLOADING_SERVER_MESSAGE),
    signal
  )
  const javaExecutable = await ensureJava(
    javaMajorVersion,
    (progress) => onProgress(progress, DOWNLOADING_JAVA_MESSAGE),
    signal
  )
  return { javaExecutable, serverJar }
}
