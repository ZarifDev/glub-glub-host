import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { GroupSettings, ModFile } from '../../shared/contract'
import { SETTINGS_FILE } from '../group/repo-layout'
import { readFileIfExists, readJsonIfExists } from '../storage/stored-file'
import { runConcurrently } from '../storage/run-concurrently'
import { syncPathsFor } from '../sync/sync-paths'
import { MODS_FOLDER } from './pack-folders'
import { findMetadata, METADATA_ENTRIES } from './mod-metadata'
import { jarEntryReader } from './server-mods'

// Forge writes what each player's game brought only to this file, a moment before the login line.
const SERVER_DEBUG_LOG = join('logs', 'debug.log')
// The login line can reach the console before the file; reading too soon would judge an older login.
const LOG_SETTLE_MS = 2_000
const MOD_LIST_LINE = /Received client connection with modlist \[([^\]]*)\]/
// Through the relay or in a world opened to LAN there is no slash before the address, and the list is there all the same.
const LOGIN_LINE = /\]: [A-Za-z0-9_]{1,16}\[.+\] logged in with entity id /
// A game is refused right after its list is read, which then belongs to nobody who gets in.
const REFUSAL_LINE = /GameProfile@.+ lost connection: Connection closed/

/**
 * The mod lists that may belong to this player's login, none when the log has no trace of it. Games arriving
 * together leave no way to tell whose list is whose, so all of theirs are answered.
 */
export function findClientModLists(log: string, playerName: string): string[][] {
  let arriving: string[] = []
  let previous: string[] = []
  let found: string[] = []
  for (const line of log.split('\n')) {
    const list = MOD_LIST_LINE.exec(line)?.[1]
    if (list !== undefined) arriving.push(list)
    if (REFUSAL_LINE.test(line)) arriving.pop()
    if (!LOGIN_LINE.test(line)) continue
    // A login with no list of its own arrived together with the one before it.
    const candidates = arriving.length > 0 ? arriving : previous
    if (line.includes(`]: ${playerName}[`)) found = candidates
    previous = candidates
    arriving = []
  }
  return found.map((list) => list.split(',').map((id) => id.trim()))
}

// A mod that only changes what its player sees is no reason to keep them out.
const isNeededToJoin = (file: ModFile): boolean => !file.isClientOnly && !file.isGameOnly

/**
 * The mods none of the candidate lists has. With more than one list, someone else's must never turn away
 * a player whose own list is complete.
 */
export const findAbsentMods = (required: string[][], lists: string[][]): string[] =>
  required.flatMap((ids) => (lists.some((brought) => ids.some((id) => brought.includes(id))) ? [] : ids[0]))

// Keyed by hash: opening hundreds of jars is only worth doing once.
const idsBySha1 = new Map<string, string[]>()

async function readRequiredIds(files: ModFile[], modsDir: string): Promise<string[][]> {
  const read = jarEntryReader(modsDir)
  const readIds = async (file: ModFile) => {
    // Only what Forge loads shows in the list; a jar made for another loader must never be asked for.
    if (!idsBySha1.has(file.sha1)) idsBySha1.set(file.sha1, (await findMetadata((entry) => read(file.name, entry), METADATA_ENTRIES.forge))?.metadata.provides ?? [])
  }
  await runConcurrently(files, readIds, new AbortController().signal)
  // A jar that names no mod never shows in the list, so it cannot be asked for.
  return files.map((file) => idsBySha1.get(file.sha1)!).filter((ids) => ids.length > 0)
}

/** Which of the group's mods this player's game came without. `runDir` holds the log of whoever served them. */
export async function findMissingMods(serverDir: string, playerName: string, runDir = serverDir): Promise<string[]> {
  await delay(LOG_SETTLE_MS)
  const settings = await readJsonIfExists<GroupSettings>(join(serverDir, SETTINGS_FILE))
  const log = await readFileIfExists(join(runDir, SERVER_DEBUG_LOG))
  const lists = log ? findClientModLists(log.toString('utf8'), playerName) : []
  if (!settings?.mods || lists.length === 0) return []
  const required = await readRequiredIds(settings.mods.files.filter(isNeededToJoin), join(syncPathsFor(serverDir).game, MODS_FOLDER))
  return findAbsentMods(required, lists)
}
