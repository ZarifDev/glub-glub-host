import { createHash } from 'node:crypto'
import type { ModFile } from '../../shared/contract'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'
import { syncPathsFor } from '../sync/sync-paths'
import { pickServerMods, type ReadJarEntry } from './server-mods'

// Raise it whenever pickServerMods decides differently, so an old answer is not kept after an app update.
const PICK_RULES_VERSION = 1

interface PickedMods {
  key: string
  names: string[]
}

/** The pick only depends on the jars' contents, on what crashed and on the rules, so it is read from the jars once per change. */
const keyOf = (files: ModFile[], rejected: string[]): string =>
  createHash('sha1')
    .update(JSON.stringify([PICK_RULES_VERSION, files.map(({ sha1, isClientOnly, isGameOnly }) => [sha1, isClientOnly, isGameOnly]).sort(), [...rejected].sort()]))
    .digest('hex')

const isPickedMods = (value: unknown): value is PickedMods =>
  typeof value === 'object' && value !== null && typeof (value as PickedMods).key === 'string' && Array.isArray((value as PickedMods).names)

/** A cache only saves time, so one that cannot be read or written never stops the server from opening. */
async function readCached(path: string, key: string): Promise<string[] | undefined> {
  try {
    const cached = await readJsonIfExists<unknown>(path)
    return isPickedMods(cached) && cached.key === key ? cached.names : undefined
  } catch (error) {
    console.warn('Seleção de mods guardada ilegível, refazendo', error)
    return undefined
  }
}

/** The mods the server last opened with on this PC. */
export async function readLastServerMods(serverDir: string): Promise<string[] | undefined> {
  const cached = await readJsonIfExists<unknown>(syncPathsFor(serverDir).pickedServerMods).catch(() => undefined)
  return isPickedMods(cached) ? cached.names : undefined
}

export async function pickServerModsCached(serverDir: string, files: ModFile[], read: ReadJarEntry, rejected: string[]): Promise<string[]> {
  const path = syncPathsFor(serverDir).pickedServerMods
  const key = keyOf(files, rejected)
  const cached = await readCached(path, key)
  if (cached) return cached
  const names = await pickServerMods(files, read, rejected)
  await writeJsonAtomic(path, { key, names } satisfies PickedMods).catch((error: unknown) => console.warn('Seleção de mods não guardada', error))
  return names
}
