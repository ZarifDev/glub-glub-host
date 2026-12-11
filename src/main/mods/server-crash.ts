import { readdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissingFileError, readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { MODS_FOLDER } from './pack-folders'

const CRASH_REPORTS_FOLDER = 'crash-reports'
const MOD_SECTION_START = /^-- MOD /m
// What the loader says when a mod reaches for the part of the game that draws on screen.
const CLIENT_CODE_ON_SERVER = /for invalid dist DEDICATED_SERVER/
const MOD_FILE_PATTERN = /Mod File: .*[\\/]([^\\/\r\n]+\.jar)/

export function findClientOnlyCulprits(report: string): string[] {
  return report
    .split(MOD_SECTION_START)
    .slice(1)
    .filter((section) => CLIENT_CODE_ON_SERVER.test(section))
    .flatMap((section) => MOD_FILE_PATTERN.exec(section)?.[1] ?? [])
}

export const readRejectedMods = async (serverDir: string): Promise<string[]> =>
  (await readJsonIfExists<string[]>(syncPathsFor(serverDir).rejectedMods)) ?? []

async function readReportsSince(serverDir: string, since: number): Promise<string> {
  const folder = join(serverDir, CRASH_REPORTS_FOLDER)
  let names: string[]
  try {
    names = await readdir(folder)
  } catch (error) {
    if (isMissingFileError(error)) return ''
    throw error
  }
  const reports = []
  for (const name of names) {
    const path = join(folder, name)
    if ((await stat(path)).mtimeMs >= since) reports.push(await readFile(path, 'utf8'))
  }
  return reports.join('\n')
}

/** True when the crash named mods to leave out, so starting again can work. They are remembered for next time. */
export async function rejectCrashingMods(serverDir: string, since: number): Promise<boolean> {
  const rejected = await readRejectedMods(serverDir)
  const culprits = findClientOnlyCulprits(await readReportsSince(serverDir, since)).filter((name) => !rejected.includes(name))
  if (culprits.length === 0) return false
  console.warn('Mods tirados do servidor', culprits)
  for (const name of culprits) await rm(join(serverDir, MODS_FOLDER, name), { force: true })
  await writeJsonAtomic(syncPathsFor(serverDir).rejectedMods, [...rejected, ...new Set(culprits)])
  return true
}
