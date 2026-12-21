/**
 * Xaero and JEI keep maps, waypoints and bookmarks per server address, so each new address looked like a new
 * world. This brings what every address of the group collected into the one the app now always uses.
 * Nothing is deleted: what is merged away or written over goes to the game's backup folder.
 */
import { mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { copyFileAtomic, pathExists, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'

const MAP_ROOTS = [join('xaero', 'world-map'), join('xaero', 'minimap'), 'XaeroWorldMap', 'XaeroWaypoints']
const BOOKMARKS_ROOT = join('config', 'jei', 'world', 'server')
const BACKUP_FOLDER = 'glub-glub-backup'
const UNIFIED_PREFIX = 'unified-'
// Inside a backup: what was written over, and what went back to the game.
const REPLACED_FOLDER = 'replaced'
const RETURNED_FOLDER = 'returned'
// Written once, after the copies of the pack in every launcher have been put together.
const UNIFIED_MARK = 'glub-glub-unified.json'
const STABLE_ADDRESS = 'localhost'
const STABLE_MAP_FOLDER = `Multiplayer_${STABLE_ADDRESS}`
// Only what was kept by address: a world's own folder may be a copy of the group's that the player plays apart.
const ADDRESS_FOLDER = /^Multiplayer_/
// Radmin and this PC: where the app itself ever put the group's server.
const APP_ADDRESS_FOLDER = /^Multiplayer_(26|127)\./
// Drawn from the map's pieces and drawn again when missing.
const MAP_CACHE_FOLDER = /^cache/
const MAP_CACHE_FILE = /\.xwmc/
// The server's own id of a world. A copy of the world hosted elsewhere has the same one, so alone it proves nothing.
const WORLD_ID = /mw\$-?\d+/
const WAYPOINT_LINE = 'waypoint:'
const SETS_LINE = 'sets:'

const list = (dir: string): Promise<string[]> => readdir(dir).catch(() => [])

async function listFiles(root: string): Promise<string[]> {
  const found = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])
  return found.filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)))
}

async function worldIdsIn(folder: string): Promise<string[]> {
  const names = await readdir(folder, { recursive: true }).catch(() => [] as string[])
  return names.flatMap((name) => WORLD_ID.exec(name)?.[0] ?? [])
}

/** The game writes `26.1.2.3` as `26_1_2_3` in one mod and keeps it in the other. */
async function bookmarkFolders(gameDir: string, serverName: string): Promise<string[]> {
  return (await list(join(gameDir, BOOKMARKS_ROOT))).filter((name) => name.startsWith(`${serverName} (`))
}

async function addressFoldersOfGroup(gameDirs: string[], serverName: string): Promise<Set<string>> {
  const folders = new Set<string>()
  for (const gameDir of gameDirs) {
    for (const name of await bookmarkFolders(gameDir, serverName)) {
      folders.add(`Multiplayer_${name.slice(serverName.length + 2, -1).replaceAll('_', '.')}`)
    }
  }
  return folders
}

async function worldIdsOfGroup(gameDirs: string[], folders: Set<string>): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const gameDir of gameDirs) {
    for (const root of MAP_ROOTS) {
      for (const folder of folders) for (const id of await worldIdsIn(join(gameDir, root, folder))) ids.add(id)
    }
  }
  return ids
}

function mergeWaypoints(kept: string, added: string): string {
  const lines = kept.split(/\r?\n/).filter((line) => line !== '')
  const present = new Set(lines)
  const incoming = added.split(/\r?\n/)
  const sets = [...lines, ...incoming].filter((line) => line.startsWith(SETS_LINE)).flatMap((line) => line.slice(SETS_LINE.length).split(':'))
  const header = sets.length > 0 ? [SETS_LINE + [...new Set(sets)].join(':')] : []
  const waypoints = incoming.filter((line) => line.startsWith(WAYPOINT_LINE) && !present.has(line))
  return [...header, ...lines.filter((line) => !line.startsWith(SETS_LINE)), ...waypoints, ''].join('\n')
}

function mergeBookmarks(kept: string, added: string): string {
  // A file cut short by a power cut reads as nothing to add.
  const entriesOf = (text: string): unknown[] => {
    try {
      return JSON.parse(text) as unknown[]
    } catch {
      return []
    }
  }
  const entries = [...entriesOf(kept), ...entriesOf(added)]
  const unique = [...new Map(entries.map((entry) => [JSON.stringify(entry), entry])).values()]
  return `[\n${unique.map((entry) => `  ${JSON.stringify(entry)}`).join(',\n')}\n]`
}

/** The drawing kept of a piece of map that changed would hide what was added to it. */
async function dropCache(region: string): Promise<void> {
  const folder = dirname(region)
  const name = basename(region, '.zip')
  for (const cache of (await list(folder)).filter((entry) => MAP_CACHE_FOLDER.test(entry))) {
    for (const file of await readdir(join(folder, cache), { recursive: true }).catch(() => [] as string[])) {
      if (basename(file).startsWith(`${name}.xwmc`)) await rm(join(folder, cache, file), { force: true })
    }
  }
}

/** Waypoints and bookmarks are added up; of a piece of map, the more explored one stays; settings stay as they are. */
async function mergeFile(source: string, target: string, replaced: string): Promise<void> {
  if (MAP_CACHE_FILE.test(source)) return
  if (!(await pathExists(target))) return copyFileAtomic(source, target)
  const merge = /mw\$.*\.txt$/.test(target) ? mergeWaypoints : target.endsWith('bookmarks.json') ? mergeBookmarks : undefined
  if (merge) {
    const before = await readFile(target, 'utf8')
    const merged = merge(before, await readFile(source, 'utf8'))
    if (merged === before) return
    await copyFileAtomic(target, replaced)
    return writeFileAtomic(target, Buffer.from(merged))
  }
  if (!target.endsWith('.zip') || (await stat(source)).size <= (await stat(target)).size) return
  await copyFileAtomic(target, replaced)
  await copyFileAtomic(source, target)
  await dropCache(target)
}

async function mergeFolder(source: string, target: string, replacedDir: string): Promise<void> {
  for (const file of await listFiles(source)) {
    await mergeFile(join(source, file), join(target, file), join(replacedDir, file))
  }
}

/** The data folders of one game that the group's stable one must receive, by root. */
async function strayFolders(gameDir: string, serverName: string, addresses: Set<string>, ids: Set<string>) {
  const strays: { root: string; name: string; target: string }[] = []
  for (const root of MAP_ROOTS) {
    for (const name of await list(join(gameDir, root))) {
      if (name === STABLE_MAP_FOLDER || !ADDRESS_FOLDER.test(name)) continue
      const isOfGroup =
        addresses.has(name) || (APP_ADDRESS_FOLDER.test(name) && (await worldIdsIn(join(gameDir, root, name))).some((id) => ids.has(id)))
      if (isOfGroup) strays.push({ root, name, target: STABLE_MAP_FOLDER })
    }
  }
  const stable = `${serverName} (${STABLE_ADDRESS})`
  for (const name of await bookmarkFolders(gameDir, serverName)) {
    // With the port in it, it is the address of whoever had the game's port taken, and still in use.
    if (!name.startsWith(`${serverName} (${STABLE_ADDRESS}`)) strays.push({ root: BOOKMARKS_ROOT, name, target: stable })
  }
  return strays
}

async function gather(gameDir: string, serverName: string, addresses: Set<string>, ids: Set<string>): Promise<void> {
  const backup = join(gameDir, BACKUP_FOLDER, `${UNIFIED_PREFIX}${Date.now()}`)
  for (const { root, name, target } of await strayFolders(gameDir, serverName, addresses, ids)) {
    const source = join(gameDir, root, name)
    await mergeFolder(source, join(gameDir, root, target), join(backup, REPLACED_FOLDER, root, target))
    await mkdir(join(backup, root), { recursive: true })
    await rename(source, join(backup, root, name))
  }
}

async function listUnifiedBackups(gameDir: string): Promise<string[]> {
  const names = (await list(join(gameDir, BACKUP_FOLDER))).filter((name) => name.startsWith(UNIFIED_PREFIX))
  return names.sort().map((name) => join(gameDir, BACKUP_FOLDER, name))
}

/** Older versions took a copy of the world on another server for the group's: its maps go back to their own address. */
async function returnOthersMaps(gameDir: string, serverName: string, addresses: Set<string>): Promise<void> {
  const backups = await listUnifiedBackups(gameDir)
  const once = await addressFoldersOfGroup(backups, serverName)
  for (const backup of backups) {
    for (const root of MAP_ROOTS) {
      for (const name of await list(join(backup, root))) {
        if (!ADDRESS_FOLDER.test(name) || APP_ADDRESS_FOLDER.test(name) || addresses.has(name) || once.has(name)) continue
        const source = join(backup, root, name)
        await mergeFolder(source, join(gameDir, root, name), join(backup, REPLACED_FOLDER, root, name))
        await mkdir(join(backup, RETURNED_FOLDER, root), { recursive: true })
        await rename(source, join(backup, RETURNED_FOLDER, root, name))
      }
    }
  }
}

/** What each launcher's copy, and what earlier copies between them set aside, still holds of the group. */
async function addFromOtherGames(gameDir: string, gameDirs: string[], serverName: string, addresses: Set<string>): Promise<void> {
  const replaced = join(gameDir, BACKUP_FOLDER, `${UNIFIED_PREFIX}${Date.now()}`, REPLACED_FOLDER)
  const slugs = [STABLE_ADDRESS, ...[...addresses].map((folder) => folder.slice('Multiplayer_'.length).replaceAll('.', '_'))]
  const stable = [
    ...MAP_ROOTS.map((root) => ({ into: join(root, STABLE_MAP_FOLDER), from: [STABLE_MAP_FOLDER, ...addresses].map((name) => join(root, name)) })),
    { into: join(BOOKMARKS_ROOT, `${serverName} (${STABLE_ADDRESS})`), from: slugs.map((slug) => join(BOOKMARKS_ROOT, `${serverName} (${slug})`)) }
  ]
  for (const other of gameDirs.flatMap((dir) => [dir, join(dir, BACKUP_FOLDER)])) {
    if (other === gameDir) continue
    for (const { into, from } of stable) {
      for (const folder of new Set(from)) await mergeFolder(join(other, folder), join(gameDir, into), join(replaced, into))
    }
  }
}

/** Must not run with a game open: it writes these files itself. */
export async function unifyServerData(gameDirs: string[], serverName: string): Promise<void> {
  // Windows paths come in any casing.
  const unique = [...new Map(gameDirs.map((dir) => [dir.toLowerCase(), dir])).values()]
  const addresses = await addressFoldersOfGroup(unique, serverName)
  // Never listed for this group on this PC: whatever is at these addresses is somebody else's.
  if (addresses.size === 0) return
  const ids = await worldIdsOfGroup(unique, addresses)
  for (const gameDir of unique) {
    await returnOthersMaps(gameDir, serverName, addresses)
    await gather(gameDir, serverName, addresses, ids)
  }
  for (const gameDir of unique) {
    const mark = join(gameDir, UNIFIED_MARK)
    if (await pathExists(mark)) continue
    await addFromOtherGames(gameDir, unique, serverName, addresses)
    await writeJsonAtomic(mark, true)
  }
}
