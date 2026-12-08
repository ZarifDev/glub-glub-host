import { shell } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { pickRadminIp } from './radmin-interface'

const execFileAsync = promisify(execFile)

const RADMIN_FOLDER = 'Radmin VPN'
const RADMIN_GUI_FILE = 'RvRvpnGui.exe'
const RADMIN_SERVICE = 'RvControlSvc'
const RADMIN_WEBSITE = 'https://www.radmin-vpn.com/'
const SERVICE_RUNNING_PATTERN = /RUNNING/

function findRadminExecutable(): string | undefined {
  const programFilesDirs = [process.env['ProgramFiles(x86)'], process.env['ProgramFiles']]
  return programFilesDirs
    .filter((dir): dir is string => Boolean(dir))
    .map((dir) => join(dir, RADMIN_FOLDER, RADMIN_GUI_FILE))
    .find((path) => existsSync(path))
}

export function isRadminInstalled(): boolean {
  return findRadminExecutable() !== undefined
}

export async function findRadminIp(): Promise<string | undefined> {
  return pickRadminIp(networkInterfaces())
}

export async function ensureRadminService(): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync('sc', ['query', RADMIN_SERVICE])
    if (SERVICE_RUNNING_PATTERN.test(stdout)) return undefined
    await execFileAsync('sc', ['start', RADMIN_SERVICE])
    return undefined
  } catch {
    return 'Serviço do Radmin parado'
  }
}

export async function openRadmin(): Promise<void> {
  const executable = findRadminExecutable()
  if (!executable) {
    await shell.openExternal(RADMIN_WEBSITE)
    return
  }
  const failure = await shell.openPath(executable)
  if (failure) throw new Error(failure)
}
