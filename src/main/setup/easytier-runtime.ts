import { execFile } from 'node:child_process'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { EASYTIER_CLI_FILE, EASYTIER_CORE_FILE, getRuntimeDir } from '../app/app-paths'
import { pathExists } from '../storage/stored-file'
import { downloadVerified, type ProgressListener } from './download-file'

const execFileAsync = promisify(execFile)

export const EASYTIER_VERSION = '2.6.4'
export const EASYTIER_ARCHIVE_URL = `https://github.com/EasyTier/EasyTier/releases/download/v${EASYTIER_VERSION}/easytier-windows-x86_64-v${EASYTIER_VERSION}.zip`
const EASYTIER_ARCHIVE_SHA256 = '27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84'
const ARCHIVE_ROOT_FOLDERS = 1
const WINDOWS_TAR = join(process.env['SystemRoot'] ?? 'C:\Windows', 'System32', 'tar.exe')

export interface EasyTierPaths {
  core: string
  cli: string
}

export const easyTierDirIn = (runtimeDir: string): string => join(runtimeDir, `easytier-${EASYTIER_VERSION}`)

export const easyTierPathsIn = (easyTierDir: string): EasyTierPaths => ({
  core: join(easyTierDir, EASYTIER_CORE_FILE),
  cli: join(easyTierDir, EASYTIER_CLI_FILE)
})

export const getEasyTierPaths = (): EasyTierPaths => easyTierPathsIn(easyTierDirIn(getRuntimeDir()))

async function extractArchive(archivePath: string, easyTierDir: string): Promise<void> {
  const extractDir = `${easyTierDir}.extracting`
  await rm(extractDir, { recursive: true, force: true })
  await mkdir(extractDir, { recursive: true })
  await execFileAsync(WINDOWS_TAR, ['-xf', archivePath, '-C', extractDir, '--strip-components', String(ARCHIVE_ROOT_FOLDERS)], {
    windowsHide: true
  })
  await rename(extractDir, easyTierDir)
}

/** Packet.dll belongs to Npcap, whose license forbids shipping it, so the official release is downloaded instead. */
export async function ensureEasyTier(signal: AbortSignal, onProgress: ProgressListener): Promise<EasyTierPaths> {
  const easyTierDir = easyTierDirIn(getRuntimeDir())
  const paths = easyTierPathsIn(easyTierDir)
  if (await pathExists(paths.core)) return paths
  const archivePath = `${easyTierDir}.zip`
  await rm(easyTierDir, { recursive: true, force: true })
  await downloadVerified(EASYTIER_ARCHIVE_URL, archivePath, { algorithm: 'sha256', digest: EASYTIER_ARCHIVE_SHA256 }, onProgress, signal)
  await extractArchive(archivePath, easyTierDir)
  await rm(archivePath, { force: true })
  return paths
}
