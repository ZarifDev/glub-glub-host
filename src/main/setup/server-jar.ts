import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { GroupSettings, RuntimePaths, TransferProgress } from '../../shared/contract'
import { getRuntimeDir } from '../app-paths'
import { downloadFile } from './download-file'
import { ensureJava } from './java-runtime'
import { fetchServerRelease } from './version-manifest'

const DOWNLOADING_SERVER_MESSAGE = 'Baixando o servidor'
const DOWNLOADING_JAVA_MESSAGE = 'Baixando o Java'

export interface ServerJar {
  serverJar: string
  javaMajorVersion: number
}

async function hashSha1(path: string): Promise<string> {
  const hash = createHash('sha1')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export async function ensureServerJar(
  minecraftVersion: string,
  onProgress: (progress: TransferProgress) => void,
  signal?: AbortSignal
): Promise<ServerJar> {
  const release = await fetchServerRelease(minecraftVersion)
  const serverJar = join(getRuntimeDir(), `server-${minecraftVersion}.jar`)
  const isValid = async (): Promise<boolean> => (await hashSha1(serverJar)) === release.sha1

  if (existsSync(serverJar) && (await isValid())) {
    return { serverJar, javaMajorVersion: release.javaMajorVersion }
  }
  await downloadFile(release.serverUrl, serverJar, onProgress, signal)
  if (!(await isValid())) {
    await rm(serverJar, { force: true })
    throw new Error(`O servidor ${minecraftVersion} baixado está corrompido`)
  }
  return { serverJar, javaMajorVersion: release.javaMajorVersion }
}

export async function ensureRuntime(
  settings: GroupSettings,
  onProgress: (progress: TransferProgress, message: string) => void,
  signal?: AbortSignal
): Promise<RuntimePaths> {
  const { serverJar, javaMajorVersion } = await ensureServerJar(
    settings.minecraftVersion,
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
