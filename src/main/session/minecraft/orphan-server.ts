import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { getServerPidPath } from '../../app/app-paths'
import { readFileIfExists, writeFileAtomic } from '../../storage/stored-file'

const execFileAsync = promisify(execFile)

const JAVA_IMAGE_NAME = 'java.exe'

export const recordServerPid = (pid: number): Promise<void> => writeFileAtomic(getServerPidPath(), String(pid))

export const clearServerPid = (): Promise<void> => rm(getServerPidPath(), { force: true })

async function isJavaProcess(pid: number): Promise<boolean> {
  const { stdout } = await execFileAsync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true })
  return stdout.toLowerCase().includes(`"${JAVA_IMAGE_NAME}"`)
}

/** A server left running by a crashed app would hold the port and the world files. */
export async function killOrphanServer(): Promise<void> {
  const recorded = await readFileIfExists(getServerPidPath())
  const pid = Number(recorded?.toString('utf8'))
  if (!Number.isInteger(pid) || pid <= 0) return
  if (await isJavaProcess(pid)) await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  await clearServerPid()
}
