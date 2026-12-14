import { lstat, mkdir, readdir, rmdir, symlink } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { pathExists } from '../../storage/stored-file'
import { SAVES_FOLDER } from '../../world/saves-dir'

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

/**
 * Shows the group's world in every game, without a copy that could go stale: a junction needs no permission
 * and the game does not treat it as a symbolic link. A folder already there under that name is left alone.
 */
export async function linkWorld(worldDir: string, gameDirs: string[]): Promise<string[]> {
  const links: string[] = []
  for (const gameDir of gameDirs) {
    const link = join(gameDir, SAVES_FOLDER, basename(worldDir))
    if (resolve(link).toLowerCase() === resolve(worldDir).toLowerCase()) continue
    // A junction left behind may point where the world no longer is, so it is made again.
    const isOldLink = await lstat(link).then(
      (found) => found.isSymbolicLink(),
      () => false
    )
    if (isOldLink) await rmdir(link)
    else if (await pathExists(link)) continue
    await mkdir(join(gameDir, SAVES_FOLDER), { recursive: true })
    await symlink(worldDir, link, 'junction')
    links.push(link)
  }
  return links
}

/** Removes the junctions only; rmdir never follows one into the world. */
export async function unlinkWorld(links: string[]): Promise<void> {
  for (const link of links) await rmdir(link).catch((error) => console.warn('Atalho do mundo não removido', link, error))
}
