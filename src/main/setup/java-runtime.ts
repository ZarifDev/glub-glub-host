import { execFile } from 'node:child_process'
import type { Stats } from 'node:fs'
import { lstat, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { getRuntimeDir } from '../app/app-paths'
import { isMissingFileError, pathExists } from '../storage/stored-file'
import { makeWorkFolder } from '../storage/work-folder'
import { downloadVerified, type ProgressListener } from './download-file'

const execFileAsync = promisify(execFile)

const JAVA_FOLDER_PREFIX = 'java-'
const JAVA_EXECUTABLE = join('bin', 'java.exe')
const JAVA_CHECK_TIMEOUT_MS = 15_000
const WINDOWS_TAR = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
const ADOPTIUM_UNAVAILABLE_MESSAGE = 'Java indisponível para download'
const JAVA_MISSING_MESSAGE = 'O Java baixado veio incompleto'
const JAVA_IN_USE_MESSAGE = 'Não foi possível substituir o Java com segurança'

interface AdoptiumAsset {
  binary: { package: { link: string; checksum: string } }
}

const adoptiumAssetsUrl = (majorVersion: number): string =>
  `https://api.adoptium.net/v3/assets/latest/${majorVersion}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse`

async function findJavaExecutable(javaDir: string): Promise<string | undefined> {
  let entries
  try {
    entries = await readdir(javaDir, { withFileTypes: true })
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
  for (const entry of entries.filter((candidate) => candidate.isDirectory())) {
    const executable = join(javaDir, entry.name, JAVA_EXECUTABLE)
    if (await pathExists(executable)) return executable
  }
  return undefined
}

async function isJavaWorking(executable: string): Promise<boolean> {
  try {
    await execFileAsync(executable, ['-version'], { timeout: JAVA_CHECK_TIMEOUT_MS, windowsHide: true })
    return true
  } catch (error) {
    console.warn('Java quebrado, baixando de novo', error)
    return false
  }
}

async function fetchJrePackage(majorVersion: number, signal: AbortSignal): Promise<AdoptiumAsset['binary']['package']> {
  const response = await fetch(adoptiumAssetsUrl(majorVersion), { signal })
  if (!response.ok) throw new Error(ADOPTIUM_UNAVAILABLE_MESSAGE)
  const [asset] = (await response.json()) as AdoptiumAsset[]
  if (!asset) throw new Error(ADOPTIUM_UNAVAILABLE_MESSAGE)
  return asset.binary.package
}

async function runtimeFolder(javaDir: string): Promise<Stats | undefined> {
  try {
    const folder = await lstat(javaDir)
    if (!folder.isDirectory()) throw new Error(JAVA_IN_USE_MESSAGE)
    return folder
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

async function installJava(extracted: string, javaDir: string, original?: Stats): Promise<void> {
  const current = await runtimeFolder(javaDir)
  if (!current) return rename(extracted, javaDir)
  if (!original || current.ino !== original.ino || current.ctimeMs !== original.ctimeMs) {
    const installed = await findJavaExecutable(javaDir)
    if (installed && (await isJavaWorking(installed))) return
    throw new Error(JAVA_IN_USE_MESSAGE)
  }
  const previous = javaDir + '.removing'
  if (await pathExists(previous)) throw new Error(JAVA_IN_USE_MESSAGE)
  await rename(javaDir, previous)
  try {
    await rename(extracted, javaDir)
  } catch (error) {
    await rename(previous, javaDir)
    throw error
  }
}

export async function ensureJava(majorVersion: number, onProgress: ProgressListener, signal: AbortSignal): Promise<string> {
  const runtime = getRuntimeDir()
  const javaDir = join(runtime, `${JAVA_FOLDER_PREFIX}${majorVersion}`)
  const original = await runtimeFolder(javaDir)
  const existing = await findJavaExecutable(javaDir)
  if (existing && (await isJavaWorking(existing))) return existing
  const jrePackage = await fetchJrePackage(majorVersion, signal)
  await mkdir(runtime, { recursive: true })
  const work = await makeWorkFolder('java', runtime)
  const archivePath = join(work, 'runtime.zip')
  const extractDir = join(work, 'extracted')
  try {
    await downloadVerified(jrePackage.link, archivePath, { algorithm: 'sha256', digest: jrePackage.checksum }, onProgress, signal)
    await mkdir(extractDir)
    await execFileAsync(WINDOWS_TAR, ['-xf', archivePath, '-C', extractDir], { windowsHide: true })
    const executable = await findJavaExecutable(extractDir)
    if (!executable || !(await isJavaWorking(executable))) throw new Error(JAVA_MISSING_MESSAGE)
    signal.throwIfAborted()
    await installJava(extractDir, javaDir, original)
  } finally {
    await rm(work, { recursive: true, force: true }).catch((error) => console.warn('Pasta de instalação do Java mantida', error))
  }
  const executable = await findJavaExecutable(javaDir)
  if (!executable) throw new Error(JAVA_MISSING_MESSAGE)
  return executable
}
