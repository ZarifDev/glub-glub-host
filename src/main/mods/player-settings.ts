import { createReadStream } from 'node:fs'
import { readdir, readFile, stat, utimes } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join, sep } from 'node:path'
import { isSameDate } from '../storage/copy-changed'
import { runConcurrently } from '../storage/run-concurrently'
import { copyFileAtomic, PARTIAL_FILE_SUFFIX, pathExists, readOwnJson, statIfExists, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'
import { adaptToFolder } from './folder-marks'
import { backupSettings } from './settings-backups'
import { findWorldPlaces, isInside, type WorldNames } from './world-places'

/** Keybinds, video, server list, mod settings, waypoints and maps. Memory and Java stay with each launcher. */
const PLAYER_ENTRIES = ['options.txt', 'servers.dat', 'config', 'xaero', 'XaeroWaypoints', 'XaeroWorldMap', 'journeymap', 'local', 'shaderpacks']
// Few and small, and the ones missed at once: they go to every folder before the rest is even listed.
const FIRST_ENTRIES = ['options.txt', 'servers.dat', join('xaero', 'minimap'), 'XaeroWaypoints', join('config', 'jei', 'world')]
// What the player collects while playing: an older copy never goes over a newer one.
const COLLECTED_ENTRIES = ['xaero', 'XaeroWaypoints', 'XaeroWorldMap', 'journeymap', 'local', join('config', 'jei', 'world')]
const LAST_PLAY_FILE = join('logs', 'latest.log')
const SHARED_MARK = 'glub-glub-settings.json'
const WORLD_STARTED = /Starting integrated minecraft server|Loaded \d+ advancements|Started serving on /

async function enteredWorld(gameDir: string): Promise<boolean> {
  const log = createReadStream(join(gameDir, LAST_PLAY_FILE))
  try {
    for await (const line of createInterface({ input: log, crlfDelay: Infinity })) {
      if (!line.includes('[CHAT]') && WORLD_STARTED.test(line)) return true
    }
    return false
  } finally {
    log.destroy()
  }
}

/**
 * The folder played last among those that already share settings. One that never received them holds only
 * defaults, which must not replace what the player configured elsewhere.
 */
async function findSource(gameDirs: string[]): Promise<string | undefined> {
  const folders = await Promise.all(
    gameDirs.map(async (gameDir) => ({
      gameDir,
      playedAt: (await statIfExists(join(gameDir, LAST_PLAY_FILE)))?.mtimeMs,
      isShared: await pathExists(join(gameDir, SHARED_MARK))
    }))
  )
  const played = folders.filter((folder) => folder.playedAt !== undefined)
  const shared = played.filter((folder) => folder.isShared)
  const candidates = (shared.length > 0 ? shared : played).sort((first, second) => second.playedAt! - first.playedAt!)
  // A first launch may rewrite preferences before the player even leaves the menu.
  for (const folder of candidates) if (await enteredWorld(folder.gameDir)) return folder.gameDir
  return candidates[0]?.gameDir
}

/** Changes when any of these games is played or the pack brings other settings: until then there is nothing to share. */
export async function readSettingsStamp(gameDirs: string[], packSettings = ''): Promise<string> {
  const played = await Promise.all(gameDirs.map(async (gameDir) => (await statIfExists(join(gameDir, LAST_PLAY_FILE)))?.mtimeMs ?? 0))
  return [packSettings, ...gameDirs.map((gameDir, index) => `${gameDir.toLowerCase()}|${played[index]}`).sort()].join('\n')
}

export async function isStampedWith(stamp: string, gameDirs: string[]): Promise<boolean> {
  const stamps = await Promise.all(gameDirs.map((gameDir) => readOwnJson<string | true>(join(gameDir, SHARED_MARK))))
  return stamps.every((known) => known === stamp)
}

export async function stampSettings(stamp: string, gameDirs: string[]): Promise<void> {
  for (const gameDir of gameDirs) await writeJsonAtomic(join(gameDir, SHARED_MARK), stamp)
}

async function listFiles(root: string, entry: string): Promise<string[]> {
  const stats = await statIfExists(join(root, entry))
  if (!stats) return []
  if (entry.startsWith('shaderpacks' + sep) && !entry.endsWith('.txt')) return []
  // A copy cut short leaves its partial file behind, which must not spread to the other games.
  if (!stats.isDirectory()) return entry.endsWith(PARTIAL_FILE_SUFFIX) ? [] : [entry]
  const children = await readdir(join(root, entry))
  return (await Promise.all(children.map((child) => listFiles(root, join(entry, child))))).flat()
}

async function copyIfDifferent(sourceDir: string, targetDir: string, file: string, isCollected: boolean): Promise<void> {
  const source = join(sourceDir, file)
  const target = join(targetDir, file)
  const [wanted, current] = await Promise.all([stat(source), statIfExists(target)])
  if (current?.size === wanted.size) {
    if (isSameDate(current, wanted) && file !== 'options.txt') return
    if ((await readFile(source)).equals(await readFile(target))) {
      // Dated alike, the next pass does not read it again. What is collected never looks older than it is.
      if (!isCollected || current.mtimeMs < wanted.mtimeMs) await utimes(target, wanted.atime, wanted.mtime)
      return
    }
  }
  const adapted = current && adaptToFolder(file, await readFile(source), await readFile(target))
  // Differing only by what belongs to each folder, there is nothing to bring.
  if (adapted?.equals(await readFile(target))) return
  if (current && current.mtimeMs > wanted.mtimeMs && isCollected) return
  if (current) await backupSettings(target, targetDir, file)
  // Otherwise copied whole, date included, so the next pass sees it is the same.
  if (adapted) return writeFileAtomic(target, adapted)
  await copyFileAtomic(source, target)
}

/**
 * Gives every copy of the pack the settings of the one played last. What gets replaced is kept in a backup
 * folder. Must not run with a game open: it would write its own settings over these on exit.
 */
export async function sharePlayerSettings(gameDirs: string[], names: WorldNames, isGameRunning?: () => Promise<boolean>): Promise<boolean> {
  // Windows paths come in any casing.
  const unique = [...new Map(gameDirs.map((gameDir) => [gameDir.toLowerCase(), gameDir])).values()]
  const source = await findSource(unique)
  if (!source) return true
  const targets = unique.filter((gameDir) => gameDir !== source)
  // What a mod nobody listed keeps of this world, such as another map's waypoints.
  const places = (await findWorldPlaces(source, names)).map(({ path }) => path)
  const collected = [...COLLECTED_ENTRIES, ...places]
  for (const entries of [FIRST_ENTRIES, PLAYER_ENTRIES, places.filter((path) => !isInside(path, PLAYER_ENTRIES))]) {
    if (!(await copyEntries(source, targets, entries, collected, isGameRunning))) return false
  }
  for (const gameDir of unique) await writeJsonAtomic(join(gameDir, SHARED_MARK), true)
  return true
}

async function copyEntries(source: string, targets: string[], entries: string[], collected: string[], isGameRunning?: () => Promise<boolean>): Promise<boolean> {
  const files = (await Promise.all(entries.map((entry) => listFiles(source, entry)))).flat()
  for (const target of targets) {
    let isPaused = false
    await runConcurrently(files, async (file) => {
      if (await isGameRunning?.()) isPaused = true
      if (!isPaused) await copyIfDifferent(source, target, file, isInside(file, collected))
    }, new AbortController().signal)
    if (isPaused) return false
  }
  return true
}
