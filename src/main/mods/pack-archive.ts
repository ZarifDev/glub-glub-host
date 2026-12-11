import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
// Windows ships bsdtar, which writes and reads zip and refuses paths that leave the target folder.
export const WINDOWS_TAR = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')

export async function zipFolders(sourceDir: string, folders: string[], archive: string): Promise<void> {
  await execFileAsync(WINDOWS_TAR, ['-a', '-cf', archive, '-C', sourceDir, ...folders], { windowsHide: true })
}

export async function unzipInto(archive: string, targetDir: string): Promise<void> {
  await mkdir(targetDir, { recursive: true })
  await execFileAsync(WINDOWS_TAR, ['-xf', archive, '-C', targetDir], { windowsHide: true })
}
