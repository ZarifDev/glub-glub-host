import { lstat, mkdir, readdir, realpath, rename, rmdir, symlink } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { pathExists, readFileIfExists } from '../../storage/stored-file'
import { readLevelName } from '../../world/level-player-tag'
import { SAVES_FOLDER } from '../../world/saves-dir'
import { LEVEL_FILE } from '../../world/world-files'
import { isWorldOpen } from '../../world/world-lock'

const SCRIPT_MOD = /^kubejs-(forge|fabric).*\.jar$/i

/** Of the games that have the group's mods, those able to open a world to LAN by themselves. */
export async function findScriptableGames(gameDirs: string[]): Promise<string[]> {
  const checked = await Promise.all(
    gameDirs.map(async (dir) => {
      const mods = await readdir(join(dir, 'mods')).catch(() => [])
      return mods.some((name) => SCRIPT_MOD.test(name)) ? dir : undefined
    })
  )
  return checked.filter((dir): dir is string => Boolean(dir))
}

// Tells the group's world apart from a folder of the player's that already has its name.
const OCCUPIED_SUFFIX = ' (Glub Glub)'
// Beside the saves folder, where the game does not list worlds.
const SET_ASIDE_FOLDER = 'Mundos antigos (Glub Glub)'

/** The name the game shows for a world, or undefined when the folder holds none that can be read. */
export async function levelNameOf(worldDir: string): Promise<string | undefined> {
  const level = await readFileIfExists(join(worldDir, LEVEL_FILE))
  return level && readLevelName(gunzipSync(level))
}

/** An old copy of the group's world would be opened by mistake, so it is moved out of the game's list. Nothing is lost. */
async function setAsideOldCopy(gameDir: string, copy: string, worldDir: string): Promise<void> {
  const nameOfCopy = await levelNameOf(copy).catch((error: unknown) => void console.warn('Mundo não lido', copy, error))
  if (!nameOfCopy || nameOfCopy !== (await levelNameOf(worldDir)) || (await isWorldOpen(copy))) return
  const folder = join(gameDir, SET_ASIDE_FOLDER)
  await mkdir(folder, { recursive: true })
  await rename(copy, join(folder, `${basename(copy)} ${Date.now()}`))
}

const isLink = (path: string): Promise<boolean> =>
  lstat(path).then(
    (found) => found.isSymbolicLink(),
    () => false
  )

// A folder of the player's, as opposed to one of the app's junctions.
const isRealFolder = async (path: string): Promise<boolean> => (await pathExists(path)) && !(await isLink(path))

const isSameFolder = async (path: string, other: string): Promise<boolean> =>
  (await pathExists(path)) && (await realpath(path)).toLowerCase() === (await realpath(other)).toLowerCase()

/** The junction's path, or undefined when the game holds the world itself. */
async function linkInto(gameDir: string, worldDir: string): Promise<string | undefined> {
  const saves = join(gameDir, SAVES_FOLDER)
  let link = join(saves, basename(worldDir))
  if (resolve(link).toLowerCase() === resolve(worldDir).toLowerCase()) return undefined
  // The player's saves folder may itself lead to the group's: that is the world, not an old copy of it.
  if (!(await isLink(link)) && (await isSameFolder(link, worldDir))) return undefined
  if (await isRealFolder(link)) await setAsideOldCopy(gameDir, link, worldDir).catch((error: unknown) => console.warn('Cópia antiga não movida', link, error))
  // Whatever is still there is a different world of the player's, which keeps its name.
  if (await isRealFolder(link)) link += OCCUPIED_SUFFIX
  // A junction left behind may point where the world no longer is, so it is made again.
  if (await isLink(link)) await rmdir(link)
  else if (await pathExists(link)) throw new Error(`Sem nome livre para o mundo: ${link}`)
  await mkdir(saves, { recursive: true })
  await symlink(worldDir, link, 'junction')
  return link
}

/**
 * Shows the group's world in every game, without a copy that could go stale: a junction needs no permission
 * and the game does not treat it as a symbolic link. Nothing of the player's is deleted.
 */
export async function linkWorld(worldDir: string, gameDirs: string[]): Promise<string[]> {
  const links: string[] = []
  for (const gameDir of gameDirs) {
    const link = await linkInto(gameDir, worldDir)
    if (link) links.push(link)
  }
  return links
}

/** Takes out the shortcuts to the world that a session cut short left in the games. */
export async function removeWorldLinks(worldDir: string, gameDirs: string[]): Promise<void> {
  // A game playing it saves through its shortcut.
  if (await isWorldOpen(worldDir)) return
  const name = basename(worldDir)
  for (const gameDir of gameDirs) {
    for (const link of [name, name + OCCUPIED_SUFFIX].map((entry) => join(gameDir, SAVES_FOLDER, entry))) {
      try {
        if ((await isLink(link)) && (await realpath(link)).toLowerCase() === (await realpath(worldDir)).toLowerCase()) await rmdir(link)
      } catch (error) {
        console.warn('Atalho antigo não removido', link, error)
      }
    }
  }
}

/** Removes the junctions only; rmdir never follows one into the world. */
export async function unlinkWorld(links: string[]): Promise<void> {
  for (const link of links) await rmdir(link).catch((error) => console.warn('Atalho do mundo não removido', link, error))
}
