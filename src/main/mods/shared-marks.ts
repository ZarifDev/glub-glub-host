/**
 * Mods keep waypoints and bookmarks by where the player is: the group's world as a server is one place, the
 * same world opened in singleplayer (LAN) is another. This keeps both lists the same, removals included.
 * These formats are known, so what was added in each is put together. For any other mod, see shared-places.ts.
 */
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathExists, readFileIfExists, readOwnJson, writeFileAtomic, writeJsonAtomic } from '../storage/stored-file'
import { backupSettings } from './settings-backups'

const STATE_FILE = 'glub-glub-marks.json'
const ADDRESS = 'localhost'
const XAERO_ROOTS = [join('xaero', 'minimap'), 'XaeroWaypoints']
const XAERO_DIMENSION = /^dim%/
// Xaero's file name in singleplayer, and the pattern of the ones named after a server's world.
const XAERO_SINGLEPLAYER_FILE = 'waypoints.txt'
const XAERO_SERVER_FILE = /^mw\$.*\.txt$/
const BOOKMARKS_FILE = 'bookmarks.json'
const BOOKMARKS_ROOT = join('config', 'jei', 'world')
/** What is already put together by its format. */
export const KNOWN_FORMAT_FOLDERS = ['xaero', 'XaeroWaypoints', 'XaeroWorldMap', BOOKMARKS_ROOT]
// Losing more than this and more than half at once looks like a file replaced or cut short, not the player.
export const FEW_REMOVALS = 3

interface Format {
  /** Undefined for a file that cannot be read, which then says nothing about what the player removed. */
  read(text: string): string[] | undefined
  /** What makes two entries the same one: what is left may be edited. */
  key(item: string): string
  /** `current` is the file being replaced, when there is one. */
  write(items: string[], current: string | undefined): string
}

const linesOf = (text: string): string[] => text.split(/\r?\n/).filter((line) => line !== '')
const isWaypoint = (line: string): boolean => line.startsWith('waypoint:')
const setsOf = (line: string): string => line.split(':')[9] ?? ''

const waypoints: Format = {
  // Name and place: disabling or recolouring one is not another waypoint.
  key(line) {
    const [, name, , x, y, z] = line.split(':')
    return [name, x, y, z].join(':')
  },
  read: (text) => (text.trim() === '' ? undefined : linesOf(text).filter(isWaypoint)),
  write(items, current) {
    const kept = linesOf(current ?? '').filter((line) => !isWaypoint(line))
    const listed = kept.find((line) => line.startsWith('sets:'))?.split(':').slice(1)
    // A waypoint in a set the file does not name would not show.
    const sets = [...new Set([...(listed ?? ['gui.xaero_default']), ...items.map(setsOf).filter(Boolean)])]
    const header = listed || sets.length > 1 ? [`sets:${sets.join(':')}`] : []
    return [...header, ...kept.filter((line) => !line.startsWith('sets:')), ...items, ''].join('\n')
  }
}

const isVersion = (entry: unknown): boolean => typeof entry === 'object' && entry !== null && 'version' in entry

const bookmarks: Format = {
  key: (entry) => entry,
  read(text) {
    try {
      return (JSON.parse(text) as unknown[]).filter((entry) => !isVersion(entry)).map((entry) => JSON.stringify(entry))
    } catch {
      return undefined
    }
  },
  write(items, current) {
    const version = /\{\s*"version"\s*:\s*\d+\s*\}/.exec(current ?? '')?.[0] ?? '{"version":1}'
    return `[\n${[version, ...items].map((item) => `  ${item}`).join(',\n')}\n]`
  }
}

interface Group {
  format: Format
  /** Files that must hold the same list; what exists only in singleplayer goes to the first server one. */
  singleplayer: string[]
  server: string[]
}

const list = (dir: string): Promise<string[]> => readdir(dir).catch(() => [])

/** The server files of a dimension, the one in use (the fullest) first. */
async function serverFiles(gameDir: string, folder: string): Promise<string[]> {
  const names = (await list(join(gameDir, folder))).filter((name) => XAERO_SERVER_FILE.test(name))
  const sized = await Promise.all(names.map(async (name) => ({ name, size: (await stat(join(gameDir, folder, name))).size })))
  return sized.sort((first, second) => second.size - first.size).map(({ name }) => join(folder, name))
}

/** As Xaero names a singleplayer world's folder. */
const xaeroFolder = (world: string): string =>
  world.replaceAll('_', '%us%').replaceAll('[', '%lb%').replaceAll(']', '%rb%')

async function waypointGroups(gameDir: string, root: string, worldNames: string[]): Promise<Group[]> {
  const worlds = worldNames.map(xaeroFolder)
  const places = [`Multiplayer_${ADDRESS}`, ...worlds]
  const found = await Promise.all(places.map((place) => list(join(gameDir, root, place))))
  const dimensions = [...new Set(found.flat().filter((name) => XAERO_DIMENSION.test(name)))]
  const played = await Promise.all(worlds.map((world) => pathExists(join(gameDir, root, world))))
  // A dimension reached only in LAN takes the file name the server uses for the overworld.
  const usual = (await serverFiles(gameDir, join(root, places[0], 'dim%0')))[0]
  return Promise.all(
    dimensions.map(async (dimension) => {
      const folder = join(root, places[0], dimension)
      const server = await serverFiles(gameDir, folder)
      if (server.length === 0 && usual) server.push(join(folder, usual.slice(join(root, places[0], 'dim%0').length + 1)))
      // The world's own folder exists once it was opened; before that, the one the next LAN will use.
      const singleplayer = worlds.filter((_world, index) => played[index] || index === 0).map((world) => join(root, world, dimension, XAERO_SINGLEPLAYER_FILE))
      return { format: waypoints, singleplayer, server }
    })
  )
}

async function groupsIn(gameDir: string, worlds: string[], serverName: string): Promise<Group[]> {
  const bookmarkGroup: Group = {
    format: bookmarks,
    singleplayer: worlds.map((world) => join(BOOKMARKS_ROOT, 'local', world, BOOKMARKS_FILE)),
    server: [join(BOOKMARKS_ROOT, 'server', `${serverName} (${ADDRESS})`, BOOKMARKS_FILE)]
  }
  const xaero = await Promise.all(XAERO_ROOTS.map((root) => waypointGroups(gameDir, root, worlds)))
  return [...xaero.flat(), bookmarkGroup]
}

async function syncGroup(gameDir: string, { format, singleplayer, server }: Group, state: Record<string, string[]>): Promise<void> {
  const paths = [...singleplayer, ...server]
  const texts = await Promise.all(paths.map(async (path) => (await readFileIfExists(join(gameDir, path)))?.toString('utf8')))
  const read = texts.map((text) => (text === undefined ? undefined : format.read(text)))
  const byKey = (items: string[]): Map<string, string> => new Map(items.map((item) => [format.key(item), item]))
  const now = read.map((found) => byKey(found ?? []))
  const before = paths.map((path) => byKey(state[path] ?? []))
  const removed = new Set<string>()
  // What a file lost in a way not to be trusted goes back into it.
  const restored = paths.map(() => new Map<string, string>())
  for (const index of paths.keys()) {
    // A file that is gone removes nothing.
    if (!read[index]) continue
    const lost = [...before[index]].filter(([key]) => !now[index].has(key))
    if (lost.length > Math.max(FEW_REMOVALS, before[index].size / 2)) restored[index] = new Map(lost)
    else for (const [key] of lost) removed.add(key)
  }
  // Of the versions of one entry, the one edited since the last pass wins.
  const all = new Map<string, string>()
  const edited = new Set<string>()
  for (const [index, items] of [...now, ...restored].entries()) {
    for (const [key, item] of items) {
      if (removed.has(key)) continue
      const was = before[index]?.get(key)
      const isEdit = index < paths.length && was !== undefined && was !== item
      if (!all.has(key) || (isEdit && !edited.has(key))) all.set(key, item)
      if (isEdit) edited.add(key)
    }
  }
  const onServer = new Set(now.slice(singleplayer.length).flatMap((items) => [...items.keys()]))
  for (const [index, path] of paths.entries()) {
    const own = [...now[index].keys(), ...restored[index].keys()]
    // Server files are separate lists of the game's: each keeps its own, and only the one in use takes what is new.
    const added = index === singleplayer.length ? [...all.keys()].filter((key) => !onServer.has(key)) : []
    const keys = index < singleplayer.length ? [...all.keys()] : [...new Set([...own, ...added])]
    const wanted = keys.flatMap((key) => all.get(key) ?? [])
    state[path] = wanted
    const held = read[index] ?? []
    if (texts[index] === undefined ? wanted.length === 0 : wanted.length === held.length && wanted.every((item) => held.includes(item))) continue
    const target = join(gameDir, path)
    if (texts[index] !== undefined) await backupSettings(target, gameDir, join('marks', path))
    await writeFileAtomic(target, Buffer.from(format.write(wanted, texts[index])))
  }
}

/** Must not run with a game open: it would write its own lists over these. `worlds` are the group world's folder names. */
export async function shareMarks(gameDirs: string[], worlds: string[], serverName: string): Promise<void> {
  for (const gameDir of gameDirs) {
    const statePath = join(gameDir, STATE_FILE)
    const state = (await readOwnJson<Record<string, string[]>>(statePath)) ?? {}
    for (const group of await groupsIn(gameDir, worlds, serverName)) await syncGroup(gameDir, group, state)
    if (Object.keys(state).length > 0) await writeJsonAtomic(statePath, state)
  }
}
