import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { TransferProgress } from '../../shared/contract'
import { getRuntimeDir } from '../app-paths'
import { downloadFile } from './download-file'

const execFileAsync = promisify(execFile)

const JAVA_FOLDER_PREFIX = 'java-'
const JAVA_EXECUTABLE = join('bin', 'java.exe')
const WINDOWS_TAR = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')

const adoptiumJreUrl = (majorVersion: number): string =>
  `https://api.adoptium.net/v3/binary/latest/${majorVersion}/ga/windows/x64/jre/hotspot/normal/eclipse`

async function findJavaExecutable(javaDir: string): Promise<string | undefined> {
  if (!existsSync(javaDir)) return undefined
  const entries = await readdir(javaDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(javaDir, entry.name, JAVA_EXECUTABLE))
    .find((path) => existsSync(path))
}

export async function isJavaDownloaded(): Promise<boolean> {
  const runtimeDir = getRuntimeDir()
  if (!existsSync(runtimeDir)) return false
  const entries = await readdir(runtimeDir, { withFileTypes: true })
  const javaDirs = entries.filter((entry) => entry.isDirectory() && entry.name.startsWith(JAVA_FOLDER_PREFIX))
  const executables = await Promise.all(javaDirs.map((entry) => findJavaExecutable(join(runtimeDir, entry.name))))
  return executables.some(Boolean)
}

export async function ensureJava(
  majorVersion: number,
  onProgress: (progress: TransferProgress) => void,
  signal?: AbortSignal
): Promise<string> {
  const javaDir = join(getRuntimeDir(), `${JAVA_FOLDER_PREFIX}${majorVersion}`)
  const existing = await findJavaExecutable(javaDir)
  if (existing) return existing

  const archivePath = `${javaDir}.zip`
  const partialDir = `${javaDir}.partial`
  await downloadFile(adoptiumJreUrl(majorVersion), archivePath, onProgress, signal)
  await rm(partialDir, { recursive: true, force: true })
  await mkdir(partialDir, { recursive: true })
  await execFileAsync(WINDOWS_TAR, ['-xf', archivePath, '-C', partialDir])
  await rm(javaDir, { recursive: true, force: true })
  await rename(partialDir, javaDir)
  await rm(archivePath, { force: true })

  const executable = await findJavaExecutable(javaDir)
  if (!executable) throw new Error(`java.exe não encontrado no Java ${majorVersion} baixado`)
  return executable
}
