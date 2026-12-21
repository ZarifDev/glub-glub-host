import { execFile } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { isMissingFileError, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { MODS_CHANGED_FILE, MODS_FOLDER } from './pack-folders'
import { findInstancesFolder } from './prism-instance'

const execFileAsync = promisify(execFile)

export const GAME_FOLDERS_RECORD = 'game-folders.json'
const LOOKUP_TIMEOUT_MS = 20_000
// Starting PowerShell costs some CPU, and whoever asks may be in the middle of a match.
const LOOKUP_INTERVAL_MS = 60_000
// The command line also carries the account's access token, so only the folder ever leaves PowerShell.
// Prism, MultiMC and their forks hand the game its folder through the input stream; where its natives are tells
// the instance, when given.
const LIST_GAME_DIRS = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-CimInstance Win32_Process -Filter "Name='javaw.exe' OR Name='java.exe'" | ForEach-Object {
  $started = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()
  $process = "$($_.ProcessId)|$($_.ExecutablePath)"
  if ($_.CommandLine -match '--gameDir\\s+(?:"([^"]+)"|(\\S+))') { "$started|$($Matches[1])$($Matches[2])|$process" }
  elseif ($_.CommandLine -match 'org\\.\\w+\\.EntryPoint') {
    $folder = ''
    if ($_.CommandLine -match '-Djava\\.library\\.path=([^"]+?)[\\\\/]natives(?="|\\s|$)') {
      $folder = @('minecraft', '.minecraft') | ForEach-Object { "$($Matches[1])\\$_" } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    }
    "$started|$folder|$process"
  }
}`
// Asked several times in a row by one operation, which one answer serves.
const ANSWER_LIFETIME_MS = 5_000
// With a game open the question is settled until it closes; only a second game would be news.
const PLAYING_ANSWER_LIFETIME_MS = 60_000
// Without an answer, whatever changed this recently may be missing from a game already open.
const UNKNOWN_GAME_AGE_MS = 10 * 60_000

export interface OpenGame {
  /** Unknown for a Prism game. */
  dir?: string
  startedAt: number
  /** With `java`, its executable, what loading something into the game takes. */
  pid?: number
  java?: string
}

let lastLookup = 0

async function queryGameFolders(): Promise<string> {
  const args = ['-NoProfile', '-NonInteractive', '-Command', LIST_GAME_DIRS]
  return (await execFileAsync('powershell.exe', args, { windowsHide: true, timeout: LOOKUP_TIMEOUT_MS })).stdout
}

export const openGamesIn = (output: string): OpenGame[] =>
  output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [started, dir, pid, java] = line.split('|')
      return { startedAt: Number(started), dir: dir || undefined, ...(pid && java && { pid: Number(pid), java }) }
    })

/** Signal 0 only asks: nothing reaches the process. */
function isProcessOpen(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** One question at a time, asked again only when the last answer may have changed. */
export function createOpenGamesLookup(query: () => Promise<string>, isOpen: (pid: number) => boolean): () => Promise<OpenGame[]> {
  let last: { at: number; games: OpenGame[] } | undefined
  let asking: Promise<OpenGame[]> | undefined
  const isCurrent = ({ at, games }: { at: number; games: OpenGame[] }): boolean => {
    const age = Date.now() - at
    const pids = games.flatMap(({ pid }) => pid ?? [])
    // A game Windows tells no process of cannot be seen closing.
    if (games.length === 0 || pids.length < games.length) return age < ANSWER_LIFETIME_MS
    return age < PLAYING_ANSWER_LIFETIME_MS && pids.every(isOpen)
  }
  const ask = async (): Promise<OpenGame[]> => {
    const games = openGamesIn(await query())
    last = { at: Date.now(), games }
    return games
  }
  return async () => {
    if (last && isCurrent(last)) return last.games
    return (asking ??= ask().finally(() => (asking = undefined)))
  }
}

export const listOpenGames = createOpenGamesLookup(queryGameFolders, isProcessOpen)

export const isAnyGameRunning = async (): Promise<boolean> => (await listOpenGames()).length > 0

export const gameModsFolders = (games: OpenGame[]): string[] => games.flatMap(({ dir }) => (dir ? [join(dir, MODS_FOLDER)] : []))

function ignoreMissing(error: unknown): undefined {
  if (!isMissingFileError(error)) throw error
  return undefined
}

/** Whether a game open on this folder started before its mods were last changed. */
export async function isLoadedOutdated(gameDir: string, prismDir: string, games?: OpenGame[]): Promise<boolean> {
  const open = games ?? (await listOpenGames().catch((error: unknown) => {
    console.warn('Jogos abertos não listados', error)
    return [{ startedAt: Date.now() - UNKNOWN_GAME_AGE_MS, dir: gameDir }]
  }))
  const here = resolve(gameDir).toLowerCase()
  // A Prism game tells no folder; the player may keep its instances anywhere.
  const prismDirs = [prismDir, await findInstancesFolder(prismDir)].filter((dir): dir is string => Boolean(dir))
  const isPrismFolder = prismDirs.some((dir) => here.startsWith(resolve(dir).toLowerCase()))
  const mine = open.filter(({ dir }) => (dir ? resolve(dir).toLowerCase() === here : isPrismFolder))
  if (mine.length === 0) return false
  const modsDir = join(gameDir, MODS_FOLDER)
  const jars = (await readdir(modsDir)).filter((name) => name.toLowerCase().endsWith('.jar'))
  // Created, not modified: a copied jar keeps the source's modification time.
  const arrived = await Promise.all(jars.map(async (name) => (await stat(join(modsDir, name))).birthtimeMs))
  const changedAt = (await stat(join(gameDir, MODS_CHANGED_FILE)).catch(ignoreMissing))?.mtimeMs ?? 0
  const newest = Math.max(changedAt, ...arrived)
  return mine.some(({ startedAt }) => startedAt < newest)
}

/**
 * The mods folders of the games ever seen running on this PC, whatever launcher opened them. They are written
 * down, so a folder in no usual place is already up to date the next time, before the game opens.
 */
export async function listRunningGameFolders(recordPath: string, intervalMs = LOOKUP_INTERVAL_MS): Promise<string[]> {
  const known = (await readOwnJson<string[]>(recordPath)) ?? []
  if (Date.now() - lastLookup < intervalMs) return known
  lastLookup = Date.now()
  try {
    const all = [...new Set([...known, ...gameModsFolders(await listOpenGames())])]
    if (all.length > known.length) await writeJsonAtomic(recordPath, all)
    return all
  } catch (error) {
    console.warn('Jogos abertos não listados', error)
    return known
  }
}
