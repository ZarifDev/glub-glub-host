import { basename } from 'node:path'
import type { PendingMod } from '../../shared/contract'
import { withoutModSuffix } from '../../shared/pack-file'
import { writeJsonAtomic, readOwnJson } from '../storage/stored-file'

/** Mods picked while the server was open, kept on disk until it closes. */
export const readPendingMods = async (path: string): Promise<PendingMod[]> => (await readOwnJson<PendingMod[]>(path)) ?? []

export const pendingModOf = (file: string): PendingMod => ({ path: file, name: withoutModSuffix(basename(file)) })

export async function queueMods(path: string, added: PendingMod[]): Promise<void> {
  const kept = (await readPendingMods(path)).filter((mod) => !added.some((other) => other.path === mod.path))
  await writeJsonAtomic(path, [...kept, ...added])
}

export async function dropPendingMod(path: string, file: string): Promise<void> {
  await writeJsonAtomic(path, (await readPendingMods(path)).filter((mod) => mod.path !== file))
}

export async function markPendingFailure(path: string, file: string, error: string): Promise<void> {
  await writeJsonAtomic(path, (await readPendingMods(path)).map((mod) => (mod.path === file ? { ...mod, error } : mod)))
}
