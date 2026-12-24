import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ModDownload, ModPack } from '../../shared/contract'
import { hashFile } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { isMissingFileError, pathExists } from '../storage/stored-file'
import type { ExtrasCache } from './extras-cache'
import { currentFiles, decodeIndex, hashFolders, type ExtrasIndex, type FileHashes } from './extras-index'
import { requestFor, type ModAccess } from './install-mods'
import { unzipInto } from './pack-archive'
import { suffixOf } from './pack-extras'
import { remoteZip } from './remote-zip'
import { listZipEntries, readZipData } from './zip-entry'
import { findPackFolders, rootOf, SMALL_FILES_CONCURRENCY } from './pack-folders'


// Each one is a couple of requests: past this the whole archive arrives sooner.
const MAX_PIECES = 200
const MAX_PIECES_SHARE = 0.25

export interface ExtrasSources {
  cache: ExtrasCache
  /** Game folders of this PC, of any launcher, where the same files may already be. */
  gameDirs: string[]
}

export interface ExtrasFetch {
  pack: ModPack
  access: ModAccess
  sources: ExtrasSources
  workDir: string
  /** Told when a download starts, and the callback it answers when it ends. */
  onDownload: (size: number) => () => void
  signal: AbortSignal
}

export interface FetchedExtras {
  files: FileHashes
  /** False when the list could not be read, so the next time tries again. */
  isComplete: boolean
  /** A folder with those files, brought from wherever is nearest. */
  collect(needed: string[]): Promise<string>
}

async function moveInto(from: string, to: string, file: string): Promise<void> {
  await mkdir(dirname(join(to, file)), { recursive: true })
  await rename(join(from, file), join(to, file)).catch((error: unknown) => {
    if (!isMissingFileError(error)) throw error
    console.warn('Arquivo do modpack ausente do pacote', file)
  })
}

/** Copies what some game folder already has with the same content; answers with what none has. */
async function copyLocal(files: FileHashes, needed: string[], gameDirs: string[], target: string, signal: AbortSignal): Promise<string[]> {
  let candidates: string[] = []
  const roots = [...new Set(needed.map(rootOf))]
  for (const dir of gameDirs) for (const folder of roots) if (!candidates.includes(dir) && (await pathExists(join(dir, folder)))) candidates.push(dir)
  const missing: string[] = []
  await runConcurrently(needed, async (file) => {
    let source: string | undefined
    for (const dir of candidates) {
      // A folder that cannot be read just does not have it.
      if ((await hashFile(join(dir, file), 'sha1').catch(() => undefined)) === files[file]) {
        source = dir
        break
      }
    }
    if (!source) {
      missing.push(file)
      return
    }
    // Whoever had one likely has the next.
    candidates = [source, ...candidates.filter((dir) => dir !== source)]
    await mkdir(dirname(join(target, file)), { recursive: true })
    await copyFile(join(source, file), join(target, file))
  }, signal, SMALL_FILES_CONCURRENCY)
  return missing
}

/** Only the few files that are missing, out of the archive where it is kept. Answers with what still needs the whole of it. */
async function fetchPieces({ access, onDownload, signal }: ExtrasFetch, archive: ModDownload, files: FileHashes, needed: string[], target: string): Promise<string[]> {
  if (needed.length > MAX_PIECES) return needed
  try {
    const source = remoteZip(await requestFor(archive.url, access), archive.size, signal)
    const entries = await listZipEntries(source)
    const found = needed.flatMap((file) => (entries?.has(file) ? [{ file, entry: entries.get(file)! }] : []))
    const size = found.reduce((sum, { entry }) => sum + entry.compressedSize, 0)
    if (size > archive.size * MAX_PIECES_SHARE) return needed
    const finish = onDownload(size)
    const fetched = new Set<string>()
    await runConcurrently(found, async ({ file, entry }) => {
      const content = await readZipData(source, entry)
      if (!content || createHash('sha1').update(content).digest('hex') !== files[file]) return
      await mkdir(dirname(join(target, file)), { recursive: true })
      await writeFile(join(target, file), content)
      fetched.add(file)
    }, signal)
    finish()
    return needed.filter((file) => !fetched.has(file))
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Pedaços do pacote não baixados, baixando inteiro', error)
    return needed
  }
}

async function readIndex({ pack, access, sources, signal }: ExtrasFetch): Promise<ExtrasIndex | undefined> {
  const { extras, extrasIndex } = pack
  if (!extras || !extrasIndex) return undefined
  try {
    const path = await sources.cache.open(extrasIndex, suffixOf('extrasIndex'), () => requestFor(extrasIndex.url, access), signal)
    const index = await decodeIndex(await readFile(path))
    return index.base === extras.sha1 ? index : undefined
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Lista de configurações não lida, usando o pacote inteiro', error)
    return undefined
  }
}

/** What the pack brings besides the mods, downloading only what this PC has nowhere. */
export async function fetchExtras(request: ExtrasFetch): Promise<FetchedExtras | undefined> {
  const { pack, access, sources, workDir, onDownload, signal } = request
  if (!pack.extras) return undefined
  const unpack = async (download: ModDownload, name: string): Promise<string> => {
    const finish = onDownload(download.size)
    const archive = await sources.cache.open(download, suffixOf('extras'), () => requestFor(download.url, access), signal)
    finish()
    const folder = join(workDir, name)
    await unzipInto(archive, folder)
    return folder
  }
  const index = await readIndex(request)
  if (!index) {
    const content = await unpack(pack.extras, 'extras')
    const { hashes } = await hashFolders(content, await findPackFolders(content), signal)
    return { files: hashes, isComplete: !pack.extrasIndex, collect: async () => content }
  }
  const files = currentFiles(index)
  const { extras, extrasPatch } = pack
  return {
    files,
    isComplete: true,
    async collect(needed) {
      const content = join(workDir, 'content')
      await mkdir(content, { recursive: true })
      const missing = await copyLocal(files, needed, sources.gameDirs, content, signal)
      const patched = missing.filter((file) => Object.hasOwn(index.changes, file))
      let whole = missing.filter((file) => !Object.hasOwn(index.changes, file))
      if (patched.length > 0 && extrasPatch) {
        const folder = await unpack(extrasPatch, 'patch')
        for (const file of patched) await moveInto(folder, content, file)
      }
      if (whole.length > 0 && !(await sources.cache.has(extras, suffixOf('extras')))) whole = await fetchPieces(request, extras, files, whole, content)
      if (whole.length > 0) {
        const folder = await unpack(extras, 'extras')
        for (const file of whole) await moveInto(folder, content, file)
      }
      return content
    }
  }
}
