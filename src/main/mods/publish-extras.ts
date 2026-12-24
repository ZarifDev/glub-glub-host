import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModDownload, ModPack } from '../../shared/contract'
import type { AssetStore } from '../group-storage/group-storage'
import { hashFile } from '../setup/download-file'
import type { HashCache } from '../sync/hash-cache'
import type { ExtrasCache } from './extras-cache'
import { changesBetween, currentFiles, decodeIndex, encodeIndex, hashFolders, type ExtrasIndex, type HashedFiles } from './extras-index'
import { requestFor, type ModAccess } from './install-mods'
import { zipFolders } from './pack-archive'
import { suffixOf, type ExtrasField, type PackExtras } from './pack-extras'
import { findPackFolders, rootOf } from './pack-folders'

// Past this share the patch costs whoever joins later more than a new archive does now.
const MAX_PATCH_SHARE = 0.25

interface ExtrasUpload {
  field: ExtrasField
  path: string
  sha1: string
  size: number
}

/** What stays as the group has it, and what has to go up. */
export interface PreparedExtras {
  kept: PackExtras
  uploads: ExtrasUpload[]
}

export interface ExtrasRequest {
  gameDir: string
  access: ModAccess
  /** What the group has now, to send only what changed since. */
  current?: ModPack
  cache: ExtrasCache
  hashes?: HashCache
  workDir: string
  signal: AbortSignal
}

interface Base {
  index: ExtrasIndex
  /** Already in the group. */
  kept?: ModDownload
  /** In this PC only, from another server with nearly the same settings. */
  archive?: string
}

async function uploadOf(field: ExtrasField, path: string): Promise<ExtrasUpload> {
  return { field, path, sha1: (await hashFile(path, 'sha1'))!, size: (await stat(path)).size }
}

async function readOwnBase({ access, current, cache, signal }: ExtrasRequest): Promise<Base[]> {
  const { extras, extrasIndex } = current ?? {}
  if (!extras || !extrasIndex) return []
  try {
    const path = await cache.open(extrasIndex, suffixOf('extrasIndex'), () => requestFor(extrasIndex.url, access), signal)
    const index = await decodeIndex(await readFile(path))
    return index.base === extras.sha1 ? [{ index, kept: extras }] : []
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Lista de configurações do servidor não lida, enviando tudo', error)
    return []
  }
}

function patchBytes(changes: ExtrasIndex['changes'], sizes: HashedFiles['sizes']): number {
  return Object.entries(changes).reduce((sum, [file, hash]) => sum + (hash === null ? 0 : sizes[file]), 0)
}

async function zipPatch({ gameDir, workDir }: ExtrasRequest, changes: ExtrasIndex['changes']): Promise<string | undefined> {
  const files = Object.keys(changes).filter((file) => changes[file] !== null)
  if (files.length === 0) return undefined
  // Gathered first: hundreds of paths do not fit in one command.
  const content = join(workDir, 'patch')
  for (const file of files) {
    await mkdir(dirname(join(content, file)), { recursive: true })
    await copyFile(join(gameDir, file), join(content, file))
  }
  const path = join(workDir, 'patch.zip')
  await zipFolders(content, [...new Set(files.map(rootOf))], path)
  return path
}

/**
 * The settings, scripts and resource packs of a pack, told apart by content. Whatever the pack, a change goes up as a
 * small patch over the whole archive the group already has.
 */
export async function prepareExtras(request: ExtrasRequest): Promise<PreparedExtras> {
  const { gameDir, current, cache, hashes, workDir, signal } = request
  const own = await readOwnBase(request)
  const folders = await findPackFolders(gameDir, own.flatMap(({ index }) => Object.keys(currentFiles(index)).map(rootOf)))
  const now = await hashFolders(gameDir, folders, signal, hashes)
  if (Object.keys(now.hashes).length === 0) return { kept: {}, uploads: [] }

  const limit = MAX_PATCH_SHARE * Object.values(now.sizes).reduce((sum, size) => sum + size, 0)
  const candidates = [...own, ...(await cache.listBases())].map((base: Base) => {
    const changes = changesBetween(base.index.files, now.hashes)
    return { ...base, changes, bytes: patchBytes(changes, now.sizes) }
  }).filter(({ bytes }) => bytes <= limit)
  // The group's own needs no archive sent, so it wins whenever it still serves.
  const base = candidates.find(({ kept }) => kept) ?? candidates.sort((one, other) => one.bytes - other.bytes)[0]
  signal.throwIfAborted()

  if (base?.kept && JSON.stringify(base.changes) === JSON.stringify(base.index.changes)) {
    return { kept: { extras: base.kept, extrasIndex: current?.extrasIndex, extrasPatch: current?.extrasPatch }, uploads: [] }
  }
  const uploads: ExtrasUpload[] = []
  let index: ExtrasIndex
  if (base) {
    index = { base: base.index.base, files: base.index.files, changes: base.changes }
    if (base.archive) uploads.push(await uploadOf('extras', base.archive))
    const patch = await zipPatch(request, base.changes)
    if (patch) uploads.push(await uploadOf('extrasPatch', patch))
  } else {
    const path = join(workDir, 'extras.zip')
    await zipFolders(gameDir, folders, path)
    const archive = await uploadOf('extras', path)
    uploads.push(archive)
    index = { base: archive.sha1, files: now.hashes, changes: {} }
  }
  const indexPath = join(workDir, 'extras-index')
  await writeFile(indexPath, await encodeIndex(index))
  uploads.push(await uploadOf('extrasIndex', indexPath))
  return { kept: base?.kept ? { extras: base.kept } : {}, uploads }
}

/** The index goes last, and the group's list only changes after it: a cut sending leaves the group as it was. */
export async function sendExtras({ kept, uploads }: PreparedExtras, store: AssetStore, cache: ExtrasCache, onSent: (size: number) => void): Promise<PackExtras> {
  const sent: PackExtras = { ...kept }
  for (const { field, path, sha1, size } of uploads) {
    sent[field] = { sha1, size, url: await store.put(sha1 + suffixOf(field), () => readFile(path)) }
    onSent(size)
    // Only spares a download, so nothing fails for it.
    await cache.keep(path, sha1, suffixOf(field)).catch((error: unknown) => console.warn('Configurações do modpack não guardadas', error))
  }
  return sent
}
