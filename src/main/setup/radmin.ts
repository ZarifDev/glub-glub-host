import { shell } from 'electron'
import { execFile } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { RecoverableError } from '../../shared/describe-error'
import { pathExists } from '../storage/stored-file'
import { pickRadminIp } from './radmin-interface'

const execFileAsync = promisify(execFile)

const RADMIN_FOLDER = 'Radmin VPN'
const RADMIN_GUI_FILE = 'RvRvpnGui.exe'
const RADMIN_SERVICE = 'RvControlSvc'
const RADMIN_WEBSITE = 'https://www.radmin-vpn.com/br/'
const IP_WAIT_MS = 30_000
const IP_POLL_INTERVAL_MS = 1_000
const RADMIN_NOT_INSTALLED_MESSAGE = 'Radmin VPN não instalado'
const RADMIN_NO_NETWORK_MESSAGE = 'Radmin VPN sem rede'

export async function findRadminExecutable(): Promise<string | undefined> {
  const programFilesDirs = [process.env['ProgramFiles(x86)'], process.env['ProgramFiles']]
  for (const dir of programFilesDirs) {
    if (!dir) continue
    const executable = join(dir, RADMIN_FOLDER, RADMIN_GUI_FILE)
    if (await pathExists(executable)) return executable
  }
  return undefined
}

export async function isRadminInstalled(): Promise<boolean> {
  return (await findRadminExecutable()) !== undefined
}

export const findRadminIp = (): string | undefined => pickRadminIp(networkInterfaces())

/** Without Radmin on this PC, opens its download page instead. */
export async function openRadmin(): Promise<void> {
  const executable = await findRadminExecutable()
  if (!executable) return shell.openExternal(RADMIN_WEBSITE)
  const failure = await shell.openPath(executable)
  if (failure) throw new Error(failure)
}

async function startRadminService(): Promise<void> {
  try {
    await execFileAsync('sc', ['start', RADMIN_SERVICE], { windowsHide: true })
  } catch (error) {
    console.warn('Serviço do Radmin não iniciado', error)
  }
}

/** Starts the service once and opens Radmin, then gives the VPN time to bring up its address. */
export async function waitForRadminIp(signal: AbortSignal): Promise<string> {
  const ip = findRadminIp()
  if (ip) return ip
  if (!(await isRadminInstalled())) throw new RecoverableError(RADMIN_NOT_INSTALLED_MESSAGE, 'install-radmin')
  await startRadminService()
  await openRadmin()
  const deadline = Date.now() + IP_WAIT_MS
  while (Date.now() < deadline) {
    await delay(IP_POLL_INTERVAL_MS, undefined, { signal })
    const nextIp = findRadminIp()
    if (nextIp) return nextIp
  }
  throw new RecoverableError(RADMIN_NO_NETWORK_MESSAGE, 'open-radmin')
}
