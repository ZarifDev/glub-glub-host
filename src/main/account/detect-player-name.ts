import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { GAME_LOG, INSTANCE_GAME_FOLDERS, MINECRAFT_FOLDER } from '../launcher/game-folders'
import { isMissingFileError, readFileIfExists } from '../storage/stored-file'

/** The game names its user near the top of the log, after the loader's own lines. */
const LOG_HEAD_BYTES = 512 * 1024
const PLAYER_NAME_LINE = /Setting user: ([A-Za-z0-9_]{1,16})\b/
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/
/** Where each launcher keeps the signed-in accounts; only the nick is taken from them. */
const ACCOUNT_FILES = [
  join(MINECRAFT_FOLDER, 'launcher_accounts.json'),
  join(MINECRAFT_FOLDER, 'launcher_accounts_microsoft_store.json'),
  join('PrismLauncher', 'accounts.json')
]

interface LauncherAccount {
  active?: boolean
  profile?: { name?: string }
  minecraftProfile?: { name?: string }
}

interface LauncherAccounts {
  activeAccountLocalId?: string
  accounts?: Record<string, LauncherAccount>
}

async function readAccountName(path: string): Promise<string | undefined> {
  try {
    const content = await readFileIfExists(path)
    if (content === undefined) return undefined
    const { accounts = {}, activeAccountLocalId = '' } = JSON.parse(content.toString()) as LauncherAccounts
    const known = [accounts[activeAccountLocalId], ...Object.values(accounts).sort((first, second) => Number(second.active ?? false) - Number(first.active ?? false))]
    const names = known.map((account) => account?.minecraftProfile?.name ?? account?.profile?.name)
    return names.find((name) => name !== undefined && PLAYER_NAME.test(name))
  } catch (error) {
    console.warn('Contas do launcher não lidas', path, error)
    return undefined
  }
}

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

/** The nick of the last game played on this PC, or else of the account a launcher is signed in with. */
export async function detectPlayerName(appData: string, extraGameDirs: string[] = []): Promise<string | undefined> {
  const gameDirs = [join(appData, MINECRAFT_FOLDER), ...(await listInstanceFolders(appData)), ...extraGameDirs]
  const logs = await Promise.all(gameDirs.map((dir) => readLogHead(join(dir, GAME_LOG))))
  const newestFirst = logs.flatMap((log) => log ?? []).sort((first, second) => second.playedAt - first.playedAt)
  const played = newestFirst.map((log) => PLAYER_NAME_LINE.exec(log.head)?.[1]).find((name) => name !== undefined)
  if (played) return played
  const signedIn = await Promise.all(ACCOUNT_FILES.map((file) => readAccountName(join(appData, file))))
  return signedIn.find((name) => name !== undefined)
}
