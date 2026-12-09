import { execFile } from 'node:child_process'
import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { getRuntimeDir } from '../app/app-paths'
import { isMissingFileError, pathExists } from '../storage/stored-file'
import { downloadVerified, type ProgressListener } from './download-file'

const execFileAsync = promisify(execFile)

const JAVA_FOLDER_PREFIX = 'java-'
const JAVA_EXECUTABLE = join('bin', 'java.exe')
const JAVA_CHECK_TIMEOUT_MS = 15_000
const WINDOWS_TAR = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
const ADOPTIUM_UNAVAILABLE_MESSAGE = 'Java indisponível para download'
const JAVA_MISSING_MESSAGE = 'O Java baixado veio incompleto'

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

async function downloadJava(majorVersion: number, javaDir: string, onProgress: ProgressListener, signal: AbortSignal): Promise<void> {
  const jrePackage = await fetchJrePackage(majorVersion, signal)
  const archivePath = `${javaDir}.zip`
  const extractDir = `${javaDir}.extracting`
  await downloadVerified(jrePackage.link, archivePath, { algorithm: 'sha256', digest: jrePackage.checksum }, onProgress, signal)
  await rm(extractDir, { recursive: true, force: true })
  await mkdir(extractDir, { recursive: true })
  await execFileAsync(WINDOWS_TAR, ['-xf', archivePath, '-C', extractDir], { windowsHide: true })
  await rename(extractDir, javaDir)
  await rm(archivePath, { force: true })
}

export async function ensureJava(majorVersion: number, onProgress: ProgressListener, signal: AbortSignal): Promise<string> {
  const javaDir = join(getRuntimeDir(), `${JAVA_FOLDER_PREFIX}${majorVersion}`)
  const existing = await findJavaExecutable(javaDir)
  if (existing && (await isJavaWorking(existing))) return existing
  await rm(javaDir, { recursive: true, force: true })
  await downloadJava(majorVersion, javaDir, onProgress, signal)
  const executable = await findJavaExecutable(javaDir)
  if (!executable) throw new Error(JAVA_MISSING_MESSAGE)
  return executable
}
