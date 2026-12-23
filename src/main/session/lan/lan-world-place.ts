import { cp, lstat, mkdir, realpath, rename, rm, rmdir, stat, symlink } from 'node:fs/promises'
import { basename, dirname, join, parse } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'
import { pathExists, readFileIfExists, readJsonIfExists, writeJsonAtomic } from '../../storage/stored-file'
import { readLevelName } from '../../world/level-player-tag'
import { SAVES_FOLDER } from '../../world/saves-dir'
import { LEVEL_FILE } from '../../world/world-files'
import { isWorldOpen } from '../../world/world-lock'

export async function findLastPlayedGame(gameDirs: string[]): Promise<string | undefined> {
  const played = await Promise.all(
    gameDirs.map(async (dir) => ({ dir, at: await stat(join(dir, 'logs', 'latest.log')).then((log) => log.mtimeMs, () => 0) }))
  )
  return played.sort((first, second) => second.at - first.at)[0]?.dir
}

// Tells the group's world apart from a folder of the player's that already has its name.
const OCCUPIED_SUFFIX = ' (Glub Glub)'
// Beside the saves folder, where the game does not list worlds.
const SET_ASIDE_FOLDER = 'Mundos antigos (Glub Glub)'
// Written beside the world before it leaves, so it is found again after the app or the PC dies.
const AWAY_NOTE_SUFFIX = '.lan.json'
const PARTIAL_SUFFIX = '.partial'
const MOVED_SUFFIX = '.moved'
export const BUSY_FOLDER_CODES = new Set(['EPERM', 'EBUSY', 'EACCES'])
const RELEASE_WAITS_MS = [200, 500, 1_000, 2_000]
const missingDriveMessage = (folder: string): string => `O mundo está em ${parse(folder).root}, que não foi achado`

/** The name the game shows for a world, or undefined when the folder holds none that can be read. */
export async function levelNameOf(worldDir: string): Promise<string | undefined> {
  const level = await readFileIfExists(join(worldDir, LEVEL_FILE))
  return level && readLevelName(gunzipSync(level))
}

const isLink = (path: string): Promise<boolean> =>
  lstat(path).then(
    (found) => found.isSymbolicLink(),
    () => false
  )

// A folder that holds its own files, as opposed to a junction.
const isRealFolder = async (path: string): Promise<boolean> => (await pathExists(path)) && !(await isLink(path))

const isSameFolder = async (path: string, other: string): Promise<boolean> =>
  (await pathExists(path)) && (await pathExists(other)) && (await realpath(path)).toLowerCase() === (await realpath(other)).toLowerCase()

/** A rename, except across drives, where the source only goes once the copy is whole. */
async function transfer(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await rm(to + PARTIAL_SUFFIX, { recursive: true, force: true })
    await cp(from, to + PARTIAL_SUFFIX, { recursive: true, preserveTimestamps: true })
    await rename(to + PARTIAL_SUFFIX, to)
    await rename(from, from + MOVED_SUFFIX)
    await rm(from + MOVED_SUFFIX, { recursive: true, force: true })
  }
}

/** Puts a world that was lent to a game back in its folder. Stays put while a game has it open. */
export async function bringWorldHome(worldDir: string): Promise<void> {
  // Forge can hold region files briefly after releasing session.lock.
  for (const wait of RELEASE_WAITS_MS) {
    try {
      return await returnClosedWorld(worldDir)
    } catch (error) {
      if (!BUSY_FOLDER_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw error
      await delay(wait)
    }
  }
  await returnClosedWorld(worldDir)
}

async function returnClosedWorld(worldDir: string): Promise<void> {
  const note = worldDir + AWAY_NOTE_SUFFIX
  const away = await readJsonIfExists<string>(note)
  if (!away) return
  if (!(await isRealFolder(worldDir))) {
    // An unplugged drive still holds what was played there.
    if (!(await pathExists(parse(away).root))) throw new Error(missingDriveMessage(away))
    if (await isWorldOpen(away)) return
    const isThere = await pathExists(away)
    if (await isLink(worldDir)) await rmdir(worldDir)
    // Gone only when the player deleted it from inside the game; the group's copy comes down again.
    if (isThere) {
      try {
        await transfer(away, worldDir)
      } catch (error) {
        // Still reachable through its own folder, so nothing takes it for missing.
        await symlink(away, worldDir, 'junction')
        throw error
      }
    }
  }
  await rm(note, { force: true })
}

/** An old copy of the group's world would be opened by mistake, so it is moved out of the game's list. Nothing is lost. */
async function setAsideOldCopy(gameDir: string, copy: string, worldDir: string): Promise<void> {
  const nameOfCopy = await levelNameOf(copy)
  if (!nameOfCopy || nameOfCopy !== (await levelNameOf(worldDir)) || (await isWorldOpen(copy))) return
  const folder = join(gameDir, SET_ASIDE_FOLDER)
  await mkdir(folder, { recursive: true })
  await rename(copy, join(folder, `${basename(copy)} ${Date.now()}`))
}

/** A name in the game's saves that no world of the player's holds. */
async function freePlace(gameDir: string, worldDir: string): Promise<string> {
  const wanted = join(gameDir, SAVES_FOLDER, basename(worldDir))
  for (const place of [wanted, wanted + OCCUPIED_SUFFIX]) {
    if (await isSameFolder(place, worldDir)) await rmdir(place)
    if (await isRealFolder(place)) {
      await setAsideOldCopy(gameDir, place, worldDir).catch((error: unknown) => console.warn('Cópia antiga não movida', place, error))
    }
    if (!(await pathExists(place))) {
      // A junction that leads nowhere is left over and holds nothing.
      if (await isLink(place)) await rmdir(place)
      return place
    }
  }
  throw new Error(`Sem nome livre para o mundo em ${gameDir}`)
}

/**
 * Moves the world into a game's saves: Minecraft refuses to load a world through a junction, so the game gets
 * the real folder and the app keeps reaching it through a junction left in its place.
 */
export async function bringWorldTo(worldDir: string, gameDir: string): Promise<boolean> {
  await bringWorldHome(worldDir)
  // Still away, so a game has it open.
  if (!(await isRealFolder(worldDir)) || (await isWorldOpen(worldDir))) return false
  const saves = join(gameDir, SAVES_FOLDER)
  if (await isSameFolder(saves, dirname(worldDir))) return true
  await mkdir(saves, { recursive: true })
  const place = await freePlace(gameDir, worldDir)
  await writeJsonAtomic(worldDir + AWAY_NOTE_SUFFIX, place)
  try {
    await transfer(worldDir, place)
    await symlink(place, worldDir, 'junction')
    return true
  } catch (error) {
    await bringWorldHome(worldDir)
    throw error
  }
}

/** What the folder of a world is called where it is now. */
export const placeNameOf = async (worldDir: string): Promise<string> => basename((await readJsonIfExists<string>(worldDir + AWAY_NOTE_SUFFIX)) ?? worldDir)

/** Takes out the shortcuts to the world that an older version left in the games. */
export async function removeWorldLinks(worldDir: string, gameDirs: string[]): Promise<void> {
  // A game playing it saves through its shortcut.
  if (await isWorldOpen(worldDir)) return
  const name = basename(worldDir)
  for (const gameDir of gameDirs) {
    for (const link of [name, name + OCCUPIED_SUFFIX].map((entry) => join(gameDir, SAVES_FOLDER, entry))) {
      try {
        if ((await isLink(link)) && (await isSameFolder(link, worldDir))) await rmdir(link)
      } catch (error) {
        console.warn('Atalho antigo não removido', link, error)
      }
    }
  }
}
