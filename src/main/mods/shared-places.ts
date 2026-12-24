/**
 * A mod that keeps things by place has one for the world played in LAN and another for the same world as a server.
 * Without knowing the mod or its format, this keeps the files of both the same, removals included.
 */
import { createHash } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import { dirname, extname, join, relative, sep } from 'node:path'
import { copyFileAtomic, isZeroed, PARTIAL_FILE_SUFFIX, readFileIfExists, readOwnJson, statIfExists, writeJsonAtomic } from '../storage/stored-file'
import { backupSettings } from './settings-backups'
import { FEW_REMOVALS, KNOWN_FORMAT_FOLDERS } from './shared-marks'
import { findWorldPlaces, isInside, type WorldNames, type WorldPlace } from './world-places'

const STATE_FILE = 'glub-glub-places.json'
// Folders where many mods write side by side: the mod is the one inside.
const SHARED_PARENTS = new Set(['config', 'local'])
// Made again by the mod itself. Only folders: a player may give a mark any name.
const TEMPORARY = /cache[^\\/]*[\\/]/i

type PauseCheck = () => Promise<boolean>

interface FileState {
  hash: string
  size: number
  changedAt: number
}

/** How each file was when all the places were last the same. */
type SyncedFiles = Record<string, FileState>

interface Version extends Partial<FileState> {
  path: string
  size: number
  changedAt: number
  isUsable: boolean
}

const MISSING = { size: 0, changedAt: 0, isUsable: false }

function modOf(path: string): string | undefined {
  const parts = path.split(sep)
  const depth = SHARED_PARENTS.has(parts[0].toLowerCase()) ? 2 : 1
  return parts.length > depth ? parts.slice(0, depth).join(sep) : undefined
}

function countDifferentParts(first: string, second: string): number {
  const [one, other] = [first.split(sep), second.split(sep)]
  return one.length === other.length ? one.filter((part, index) => part !== other[index]).length : Infinity
}

const isSameKind = (first: WorldPlace, second: WorldPlace): boolean =>
  first.isFolder === second.isFolder && (first.isFolder || extname(first.path) === extname(second.path))

/** The places of one mod that are the same place: side by side, or in two folders told apart by a single name. */
function pairPlaces(places: WorldPlace[]): WorldPlace[][] {
  const worlds = places.filter(({ isServer }) => !isServer)
  const groups = new Map<string, Set<WorldPlace>>()
  for (const server of places.filter(({ isServer }) => isServer)) {
    const parent = dirname(server.path)
    const alike = worlds.filter((world) => isSameKind(world, server) && modOf(world.path) !== undefined && modOf(world.path) === modOf(server.path))
    const beside = alike.filter(({ path }) => dirname(path) === parent)
    const matched = beside.length > 0 ? beside : alike.filter(({ path }) => countDifferentParts(dirname(path), parent) === 1)
    // More than one folder could be the pair, and mixing two kinds of thing would be worse than leaving them apart.
    if (new Set(matched.map(({ path }) => dirname(path))).size !== 1) continue
    // All the server's places with the same pair go together, or an old one would win over what is new in another.
    const key = matched.map(({ path }) => path).join('|')
    groups.set(key, new Set([...(groups.get(key) ?? matched), server]))
  }
  return [...groups.values()].map((group) => [...group])
}

async function listFiles(gameDir: string, { path, isFolder }: WorldPlace): Promise<string[]> {
  if (!isFolder) return ['']
  const root = join(gameDir, path)
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries.filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((file) => !TEMPORARY.test(file) && !file.endsWith(PARTIAL_FILE_SUFFIX))
}

/** A drawn map has thousands of files, so only the ones touched since the last time are read. */
async function readVersion(gameDir: string, path: string, synced: SyncedFiles): Promise<Version> {
  const stats = await statIfExists(join(gameDir, path))
  const known = synced[path]
  if (stats && known?.size === stats.size && known.changedAt === stats.mtimeMs) return { path, ...known, isUsable: true }
  const content = stats && (await readFileIfExists(join(gameDir, path)))
  if (!stats || !content) return { path, ...MISSING }
  return { path, hash: createHash('sha1').update(content).digest('hex'), size: content.length, changedAt: stats.mtimeMs, isUsable: !isZeroed(content) }
}

/** The version the others follow: the one changed since they were the same, or at first the one with most in it. */
function chooseVersion(versions: Version[], synced: SyncedFiles): Version | undefined {
  const usable = versions.filter(({ isUsable }) => isUsable)
  const known = usable.filter(({ path }) => synced[path] !== undefined)
  const changed = known.filter(({ path, hash }) => synced[path].hash !== hash)
  if (changed.length > 0) return changed.sort((first, second) => second.changedAt - first.changedAt)[0]
  return known[0] ?? usable.sort((first, second) => second.size - first.size || second.changedAt - first.changedAt)[0]
}

/** Places that lost files in a way that looks like the player removing them, not like a folder replaced. */
function findTrustedPlaces(places: string[], filesOf: Map<string, Set<string>>, synced: SyncedFiles): Set<string> {
  return new Set(places.filter((place) => {
    const known = Object.keys(synced).filter((path) => path.startsWith(place + sep))
    const lost = known.filter((path) => !filesOf.get(place)!.has(relative(place, path)))
    return lost.length <= Math.max(FEW_REMOVALS, known.length / 2)
  }))
}

/** Answers whether it got to the end. */
async function syncPlaces(gameDir: string, places: WorldPlace[], synced: SyncedFiles, shouldPause: PauseCheck): Promise<boolean> {
  const paths = places.map(({ path }) => path)
  const filesOf = new Map(await Promise.all(places.map(async (place) => [place.path, new Set(await listFiles(gameDir, place))] as const)))
  const trusted = findTrustedPlaces(paths, filesOf, synced)
  for (const file of new Set([...filesOf.values()].flatMap((files) => [...files]))) {
    if (await shouldPause()) return false
    const versions = await Promise.all(paths.map((place) => readVersion(gameDir, join(place, file), synced)))
    const isRemoved = versions.some(({ path, hash }, index) => hash === undefined && synced[path] !== undefined && trusted.has(paths[index])) &&
      versions.every(({ path, hash }) => hash === undefined || hash === synced[path]?.hash)
    const chosen = isRemoved ? undefined : chooseVersion(versions, synced)
    if (!isRemoved && !chosen) continue
    for (const { path, hash } of versions) {
      if (hash !== chosen?.hash) {
        const target = join(gameDir, path)
        if (hash !== undefined) await backupSettings(target, gameDir, join('marks', path))
        if (chosen) await copyFileAtomic(join(gameDir, chosen.path), target)
        else await rm(target, { force: true })
      }
      const written = chosen?.hash && (await statIfExists(join(gameDir, path)))
      if (chosen?.hash && written) synced[path] = { hash: chosen.hash, size: written.size, changedAt: written.mtimeMs }
      else delete synced[path]
    }
  }
  return true
}

/** Must not run with a game open: it would write its own files over these. Answers whether it got to the end. */
export async function sharePlaces(gameDirs: string[], names: WorldNames, shouldPause: PauseCheck): Promise<boolean> {
  for (const gameDir of gameDirs) {
    const places = (await findWorldPlaces(gameDir, names)).filter(({ path }) => !isInside(path, KNOWN_FORMAT_FOLDERS))
    const pairs = pairPlaces(places)
    if (pairs.length === 0) continue
    const statePath = join(gameDir, STATE_FILE)
    const synced = (await readOwnJson<SyncedFiles>(statePath)) ?? {}
    try {
      for (const pair of pairs) if (!(await syncPlaces(gameDir, pair, synced, shouldPause))) return false
    } finally {
      // What was done stays done: a large map takes more than one pass on a slow disk.
      await writeJsonAtomic(statePath, synced)
    }
  }
  return true
}
