import { readdir } from 'node:fs/promises'
import { join, parse, sep } from 'node:path'

// A mod in the config folder may still sort its places in two folders of its own.
const MAX_DEPTH = 5
/** The app always gives the server this one address. */
const SERVER_ADDRESS = 'localhost'
const NEVER_PER_WORLD = /cache|backup|^(logs|saves|mods|crash-reports|screenshots)$|^\.|^glub-glub/i

export interface WorldNames {
  /** The names the world may have among a game's saves. */
  worlds: string[]
  /** Its name in the multiplayer list. */
  serverName: string
}

/** A file or folder that a mod named after the world, or after its server. */
export interface WorldPlace {
  path: string
  isFolder: boolean
  isServer: boolean
}

// Each mod writes spaces and symbols its own way.
const plain = (name: string): string => name.toLowerCase().replace(/%[0-9a-f]{2}/g, '').replace(/[^\p{L}\p{N}]/gu, '')

/** What any mod keeps of the group's world, told by the names it gave and never by which mod it is. */
export async function findWorldPlaces(gameDir: string, { worlds, serverName }: WorldNames): Promise<WorldPlace[]> {
  const server = plain(serverName)
  const worldNames = new Set(worlds.map(plain).filter(Boolean))
  const isServerName = (name: string): boolean => name.includes(SERVER_ADDRESS) || (server !== '' && name.includes(server))

  const search = async (parent: string, depth: number): Promise<WorldPlace[]> => {
    const entries = await readdir(join(gameDir, parent), { withFileTypes: true }).catch(() => [])
    const found = await Promise.all(entries.filter(({ name }) => !NEVER_PER_WORLD.test(name)).map(async (entry) => {
      const path = join(parent, entry.name)
      const isFolder = entry.isDirectory()
      if (!isFolder && !entry.isFile()) return []
      const name = plain(isFolder ? entry.name : parse(entry.name).name)
      const isServer = isServerName(name)
      const inside = isFolder && !isServer && depth < MAX_DEPTH ? await search(path, depth + 1) : []
      // A folder with others of these inside only happens to have the world's name.
      if (inside.length > 0) return inside
      return isServer || worldNames.has(name) ? [{ path, isFolder, isServer }] : []
    }))
    return found.flat()
  }
  return search('', 1)
}

export const isInside = (path: string, folders: string[]): boolean => folders.some((folder) => path === folder || path.startsWith(folder + sep))
