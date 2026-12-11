import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Group } from '../../shared/contract'
import { RecoverableError } from '../../shared/describe-error'
import { SerialQueue } from '../storage/serial-queue'
import { findRadminExecutable } from './radmin'
import macroScript from './radmin-macro.ps1?raw'

const execFileAsync = promisify(execFile)

const MACRO_TIMEOUT_MS = 3 * 60_000
const REJECTED_MESSAGE = 'O Radmin recusou a rede'
const REJECTED_RESULT = 'rejected'
const JOINED_RESULTS = new Set(['member', 'joined', 'created'])
// Two macros driving the same window would undo each other.
const macroQueue = new SerialQueue()

type RadminOperation = 'join' | 'leave' | 'password'
type RadminAccess = Pick<Group, 'radminNetwork' | 'radminPassword'>

/**
 * What the app does in Radmin by itself. Each call answers false when the Radmin window could not be driven,
 * so the player has to do it by hand.
 */
export interface RadminNetworks {
  /** Creates the network for the owner when it does not exist; throws Radmin's own words when it refuses. */
  join(access: RadminAccess, isOwner: boolean, signal?: AbortSignal): Promise<boolean>
  /** The owner deletes the network for everyone; anyone else only leaves it. */
  leave(access: RadminAccess, isOwner: boolean): Promise<boolean>
  changePassword(access: RadminAccess): Promise<boolean>
}

async function runMacro(
  operation: RadminOperation,
  { radminNetwork, radminPassword }: RadminAccess,
  isOwner: boolean,
  signal?: AbortSignal
): Promise<string[]> {
  const executable = await findRadminExecutable()
  if (!executable || !radminNetwork) return []
  // The password goes through the environment, which other users cannot read the way they read command lines.
  const env = {
    ...process.env,
    GLUB_RADMIN_OPERATION: operation,
    GLUB_RADMIN_NETWORK: radminNetwork,
    GLUB_RADMIN_PASSWORD: radminPassword,
    GLUB_RADMIN_IS_OWNER: String(isOwner),
    GLUB_RADMIN_EXECUTABLE: executable
  }
  const args = ['-NoProfile', '-NonInteractive', '-Command', macroScript]
  try {
    const { stdout } = await execFileAsync('powershell.exe', args, { env, signal, timeout: MACRO_TIMEOUT_MS, windowsHide: true })
    return stdout.trim().split(/\r?\n/)
  } catch (error) {
    if (signal?.aborted) throw error
    console.warn('Macro do Radmin falhou', error)
    return []
  }
}

export const radminNetworks: RadminNetworks = {
  async join(access, isOwner, signal) {
    const [result, refusal] = await macroQueue.run(() => runMacro('join', access, isOwner, signal))
    if (result === REJECTED_RESULT) throw new RecoverableError(refusal || REJECTED_MESSAGE, 'open-radmin')
    return JOINED_RESULTS.has(result)
  },
  async leave(access, isOwner) {
    // Without Radmin or a network there is nothing to leave.
    if (!access.radminNetwork || !(await findRadminExecutable())) return true
    return (await macroQueue.run(() => runMacro('leave', access, isOwner)))[0] === 'gone'
  },
  async changePassword(access) {
    return (await macroQueue.run(() => runMacro('password', access, true)))[0] === 'changed'
  }
}
