import { lstat, mkdir, readdir, rename, rmdir, symlink } from 'node:fs/promises'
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

/** The junction's path, or undefined when the game already sees the world or has no free name for it. */
async function linkInto(gameDir: string, worldDir: string): Promise<string | undefined> {
  const saves = join(gameDir, SAVES_FOLDER)
  let link = join(saves, basename(worldDir))
  if (resolve(link).toLowerCase() === resolve(worldDir).toLowerCase()) return undefined
  if ((await pathExists(link)) && !(await isLink(link))) await setAsideOldCopy(gameDir, link, worldDir)
  // Whatever is still there is a different world of the player's, which keeps its name.
  if ((await pathExists(link)) && !(await isLink(link))) link += OCCUPIED_SUFFIX
  // A junction left behind may point where the world no longer is, so it is made again.
  if (await isLink(link)) await rmdir(link)
  else if (await pathExists(link)) return undefined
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
    try {
      const link = await linkInto(gameDir, worldDir)
      if (link) links.push(link)
    } catch (error) {
      // A drive without junctions must not keep the world from the other games.
      console.warn('Mundo não mostrado no jogo', gameDir, error)
    }
  }
  return links
}

/** Removes the junctions only; rmdir never follows one into the world. */
export async function unlinkWorld(links: string[]): Promise<void> {
  for (const link of links) await rmdir(link).catch((error) => console.warn('Atalho do mundo não removido', link, error))
}
