import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { INSTANCE_GAME_FOLDERS } from '../mods/local-mod-finder'
import { isMissingFileError } from '../storage/stored-file'

const GAME_LOG = join('logs', 'latest.log')
/** The game names its user near the top of the log, after the loader's own lines. */
const LOG_HEAD_BYTES = 512 * 1024
const PLAYER_NAME_LINE = /Setting user: ([A-Za-z0-9_]{1,16})\b/

async function listInstanceFolders(appData: string): Promise<string[]> {
  const instances = join(appData, 'PrismLauncher', 'instances')
  const names = await readdir(instances).catch((error: unknown) => {
    if (isMissingFileError(error)) return []
    throw error
  })
  return names.flatMap((name) => INSTANCE_GAME_FOLDERS.map((folder) => join(instances, name, folder)))
}

async function readLogHead(path: string): Promise<{ playedAt: number; head: string } | undefined> {
  try {
    const { mtimeMs } = await stat(path)
    const file = await open(path)
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(LOG_HEAD_BYTES), 0, LOG_HEAD_BYTES, 0)
      return { playedAt: mtimeMs, head: buffer.toString('utf8', 0, bytesRead) }
    } finally {
      await file.close()
    }
  } catch (error) {
    if (isMissingFileError(error)) return undefined
    throw error
  }
}

/** The nick of the last game played on this PC, whatever the launcher or account type. */
export async function detectPlayerName(appData: string, extraGameDirs: string[] = []): Promise<string | undefined> {
  const gameDirs = [join(appData, '.minecraft'), ...(await listInstanceFolders(appData)), ...extraGameDirs]
  const logs = await Promise.all(gameDirs.map((dir) => readLogHead(join(dir, GAME_LOG))))
  const newestFirst = logs.flatMap((log) => log ?? []).sort((first, second) => second.playedAt - first.playedAt)
  return newestFirst.map((log) => PLAYER_NAME_LINE.exec(log.head)?.[1]).find((name) => name !== undefined)
}
