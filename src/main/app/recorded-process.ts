import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { readFileIfExists, writeFileAtomic } from '../storage/stored-file'

const execFileAsync = promisify(execFile)

export const recordPid = (path: string, pid: number): Promise<void> => writeFileAtomic(path, String(pid))

export const clearPid = (path: string): Promise<void> => rm(path, { force: true })

async function isRunningImage(pid: number, imageName: string): Promise<boolean> {
  const { stdout } = await execFileAsync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true })
  return stdout.toLowerCase().includes(`"${imageName}"`)
}

/** A child left running by a crashed app keeps its ports and files; the image name guards against a reused PID. */
export async function killRecordedProcess(pidPath: string, imageName: string): Promise<void> {
  const recorded = await readFileIfExists(pidPath)
  const pid = Number(recorded?.toString('utf8'))
  if (!Number.isInteger(pid) || pid <= 0) return
  if (await isRunningImage(pid, imageName)) await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
  await clearPid(pidPath)
}
