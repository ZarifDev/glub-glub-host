import { basename } from 'node:path'
import type { PendingMod } from '../../shared/contract'
import { readJsonIfExists, writeJsonAtomic } from '../storage/stored-file'

/** Mods picked while the server was open, kept on disk until it closes. */
export const readPendingMods = async (path: string): Promise<PendingMod[]> => (await readJsonIfExists<PendingMod[]>(path)) ?? []

export async function queueMods(path: string, files: string[]): Promise<void> {
  const kept = (await readPendingMods(path)).filter((mod) => !files.includes(mod.path))
  const added = files.map((file) => ({ path: file, name: basename(file).replace(/\.(jar|zip)$/i, '') }))
  await writeJsonAtomic(path, [...kept, ...added])
}

export async function dropPendingMod(path: string, file: string): Promise<void> {
  await writeJsonAtomic(path, (await readPendingMods(path)).filter((mod) => mod.path !== file))
}

export async function markPendingFailure(path: string, file: string, error: string): Promise<void> {
  await writeJsonAtomic(path, (await readPendingMods(path)).map((mod) => (mod.path === file ? { ...mod, error } : mod)))
}
