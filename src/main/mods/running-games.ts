import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { MODS_FOLDER } from './pack-folders'

const execFileAsync = promisify(execFile)

export const GAME_FOLDERS_RECORD = 'game-folders.json'
const LOOKUP_TIMEOUT_MS = 20_000
// Starting PowerShell costs some CPU, and whoever asks may be in the middle of a match.
const LOOKUP_INTERVAL_MS = 60_000
// The command line also carries the account's access token, so only the folder ever leaves PowerShell.
const LIST_GAME_DIRS = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-CimInstance Win32_Process -Filter "Name='javaw.exe' OR Name='java.exe'" | ForEach-Object {
  if ($_.CommandLine -match '--gameDir\\s+(?:"([^"]+)"|(\\S+))') { "$($Matches[1])$($Matches[2])" }
}`

let lastLookup = 0

async function queryGameFolders(): Promise<string> {
  const args = ['-NoProfile', '-NonInteractive', '-Command', LIST_GAME_DIRS]
  return (await execFileAsync('powershell.exe', args, { windowsHide: true, timeout: LOOKUP_TIMEOUT_MS })).stdout
}

export const isAnyGameRunning = async (): Promise<boolean> => (await queryGameFolders()).trim() !== ''

export const gameModsFolders = (output: string): string[] =>
  output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((gameDir) => join(gameDir, MODS_FOLDER))

/**
 * The mods folders of the games ever seen running on this PC, whatever launcher opened them. They are written
 * down, so a folder in no usual place is already up to date the next time, before the game opens.
 */
export async function listRunningGameFolders(recordPath: string, intervalMs = LOOKUP_INTERVAL_MS): Promise<string[]> {
  const known = (await readOwnJson<string[]>(recordPath)) ?? []
  if (Date.now() - lastLookup < intervalMs) return known
  lastLookup = Date.now()
  try {
    const all = [...new Set([...known, ...gameModsFolders(await queryGameFolders())])]
    if (all.length > known.length) await writeJsonAtomic(recordPath, all)
    return all
  } catch (error) {
    console.warn('Jogos abertos não listados', error)
    return known
  }
}
