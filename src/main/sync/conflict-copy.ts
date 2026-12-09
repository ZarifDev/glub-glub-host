import { basename, dirname, join } from 'node:path'
import { pickFreeName } from '../storage/pick-free-name'
import { pathExists } from '../storage/stored-file'
import { copyWorld } from './world-backup'

const pad = (value: number): string => String(value).padStart(2, '0')

/** Local time, since the player reads it in the world list; no colons, which Windows refuses in folder names. */
export function conflictCopyName(worldFolder: string, now: Date): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  return `${worldFolder} (cópia ${date} ${pad(now.getHours())}h${pad(now.getMinutes())})`
}

/** Copies the world next to itself in the saves folder, where singleplayer still opens it. */
export async function saveConflictCopy(worldDir: string, now: Date): Promise<string> {
  const savesDir = dirname(worldDir)
  const name = await pickFreeName(conflictCopyName(basename(worldDir), now), (candidate) => pathExists(join(savesDir, candidate)))
  await copyWorld(worldDir, join(savesDir, name))
  return name
}
