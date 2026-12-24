import { lstat, mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { uptime } from 'node:os'
import { join } from 'node:path'
import type { ModDownload, ModFile, ModPack, StoredRepo } from '../../shared/contract'
import { isDriveCredentials, type StorageCredentials } from '../group-storage/open-group-storage'
import { downloadVerified, hashFile, type ProgressListener } from '../setup/download-file'
import { isSafeVersion } from '../setup/version-manifest'
import { linkOrCopy } from '../storage/link-or-copy'
import { runConcurrently } from '../storage/run-concurrently'
import { copyFileAtomic, startsZeroed, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { copyChangedFiles } from '../storage/copy-changed'
import { makeWorkFolder } from '../storage/work-folder'
import { fetchExtras, type ExtrasSources } from './fetch-extras'
import type { FindLocalMod } from './local-mod-finder'
import { extrasDownloads } from './pack-extras'
import { placeExtras, removeExtra, type ShippedExtras } from './place-extras'
import { findPackFolders, INSTALLED_RECORD, isForServer, isPackFolderFile, MODS_CHANGED_FILE, MODS_FOLDER } from './pack-folders'
import { readRejectedMods } from './server-crash'
import { jarEntryReader } from './server-mods'
import { pickServerModsCached } from './server-mods-cache'

const MS_PER_SECOND = 1_000
const JAR_NAME_PATTERN = /^[^\\/:*?"<>|.][^\\/:*?"<>|]*\.jar$/i
const SHA1_PATTERN = /^[\da-f]{40}$/i
const INVALID_PACK_MESSAGE = 'Lista de mods inválida'

interface InstalledMods {
  jars: Record<string, string>
  modified?: Record<string, number>
  extras?: string
  /** Which state of the settings, where the pack tells it. */
  extrasIndex?: string
  /** When they were last placed, until a restart shows they reached the disk. */
  extrasPlacedAt?: number
  /** Files the extras archive put in the game folder, so ones the pack drops later can be removed. */
  extraFiles?: string[]
  /** What the pack last brought, to tell its news from what the player changed. */
  shippedExtras?: ShippedExtras
}

export interface ModAccess {
  repo: StoredRepo
  credentials: StorageCredentials
}

/** The list is written by whoever can push to the group, so nothing in it picks a path or an unsafe address. */
export function assertSafePack(pack: ModPack): void {
  const { files, loaderVersion } = pack
  const downloads: ModDownload[] = [...files, ...extrasDownloads(pack)]
  const isSafe =
    isSafeVersion(loaderVersion) &&
    files.every((file) => JAR_NAME_PATTERN.test(file.name)) &&
    downloads.every((download) => SHA1_PATTERN.test(download.sha1) && download.url.startsWith('https://'))
  if (!isSafe) throw new Error(INVALID_PACK_MESSAGE)
}

const DRIVE_ASSET = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/[\w-]+\?alt=media$/

/** Kept by the group itself, unlike the ones listed by their address on a mod site. */
export const isGroupAsset = (url: string, { repo, credentials }: ModAccess): boolean =>
  isDriveCredentials(credentials)
    ? DRIVE_ASSET.test(url)
    : url.toLowerCase().startsWith(`https://api.github.com/repos/${repo.owner}/${repo.name}/releases/assets/`.toLowerCase())

/** The login goes only to the group's own storage, never to another site named in the list. */
export async function requestFor(url: string, access: ModAccess): Promise<string | Request> {
  if (!isGroupAsset(url, access)) return url
  const { credentials } = access
  if (isDriveCredentials(credentials)) return new Request(url, { headers: { Authorization: `Bearer ${await credentials.readAccessToken()}` } })
  return new Request(url, { headers: { Authorization: `Bearer ${credentials.token}`, Accept: 'application/octet-stream' } })
}

/** Only files inside the pack's own folders are touched, whatever the record says. */
async function removeDroppedExtras(gameDir: string, previous: string[], current: string[], shipped: ShippedExtras = {}): Promise<void> {
  const kept = new Set(current)
  for (const file of previous.filter((old) => !kept.has(old) && isPackFolderFile(old))) await removeExtra(gameDir, file, shipped[file])
}

/**
 * Brings the group's game folder to the published list. A jar the player already has on this PC is copied
 * instead of downloaded. Only jars this app put there are removed, so a mod the player added stays.
 */
export async function installMods(
  pack: ModPack,
  gameDir: string,
  access: ModAccess,
  onProgress: ProgressListener,
  signal: AbortSignal,
  findLocal: FindLocalMod,
  extrasSources: ExtrasSources
): Promise<boolean> {
  assertSafePack(pack)
  const modsDir = join(gameDir, MODS_FOLDER)
  const recordPath = join(gameDir, INSTALLED_RECORD)
  const record = (await readOwnJson<InstalledMods>(recordPath)) ?? { jars: {} }
  await mkdir(modsDir, { recursive: true })
  const modified = (record.modified ??= {})
  const wanted = new Set(pack.files.map((file) => file.name))
  const hadMods = Object.keys(record.jars).length > 0
  const dropped = Object.keys(record.jars).filter((installed) => !wanted.has(installed))
  for (const name of dropped) {
    if (JAR_NAME_PATTERN.test(name)) {
      const path = join(modsDir, name)
      if ((await lstat(path).catch(() => undefined))?.isFile() && (await hashFile(path, 'sha1')) === record.jars[name]) {
        await rm(path, { force: true })
      }
    }
    delete record.jars[name]
    delete modified[name]
  }
  const missing = []
  for (const file of pack.files) {
    const path = join(modsDir, file.name)
    // A shared file can change through another name. Check its bytes on first use and after a write.
    const info = await stat(path).catch(() => undefined)
    if (record.jars[file.name] !== file.sha1 || !info || info.size !== file.size || (await startsZeroed(path)) ||
        (modified[file.name] !== info.mtimeMs && (await hashFile(path, 'sha1')) !== file.sha1)) {
      missing.push(file)
    } else {
      modified[file.name] = info.mtimeMs
    }
  }
  // Placed before the PC last started: a power cut may have left files with nothing in them.
  const areExtrasUnsure = record.extrasPlacedAt !== undefined && record.extrasPlacedAt < Date.now() - uptime() * MS_PER_SECOND
  const hasNewExtras = pack.extras !== undefined && (areExtrasUnsure || pack.extras.sha1 !== record.extras || pack.extrasIndex?.sha1 !== record.extrasIndex)
  if (dropped.length + missing.length > 0) await writeFile(join(gameDir, MODS_CHANGED_FILE), '')
  let totalBytes = missing.reduce((sum, file) => sum + file.size, 0)
  let doneBytes = 0
  const download = async (source: ModDownload, destination: string, abort: AbortSignal): Promise<void> => {
    const expected = { algorithm: 'sha1' as const, digest: source.sha1 }
    await downloadVerified(await requestFor(source.url, access), destination, expected, () => undefined, abort)
  }
  const place = async (source: ModFile, destination: string, abort: AbortSignal): Promise<void> => {
    const local = await findLocal(source)
    if (local) await copyFileAtomic(local, destination)
    else await download(source, destination, abort)
    doneBytes += source.size
    onProgress({ doneBytes, totalBytes })
  }
  try {
    await runConcurrently(
      missing,
      async (file, abort) => {
        await place(file, join(modsDir, file.name), abort)
        record.jars[file.name] = file.sha1
        modified[file.name] = (await stat(join(modsDir, file.name))).mtimeMs
      },
      signal
    )
    if (hasNewExtras) {
      const workDir = await makeWorkFolder('extras')
      const onDownload = (size: number) => {
        totalBytes += size
        onProgress({ doneBytes, totalBytes })
        return () => {
          doneBytes += size
          onProgress({ doneBytes, totalBytes })
        }
      }
      try {
        const extras = (await fetchExtras({ pack, access, sources: extrasSources, workDir, onDownload, signal }))!
        const extraFiles = Object.keys(extras.files)
        await removeDroppedExtras(gameDir, record.extraFiles ?? [], extraFiles, record.shippedExtras)
        const hasPlaced = await placeExtras(extras, gameDir, record.shippedExtras ?? (record.extras ? undefined : {}), signal)
        record.shippedExtras = extras.files
        record.extras = pack.extras!.sha1
        record.extrasIndex = extras.isComplete ? pack.extrasIndex?.sha1 : undefined
        record.extraFiles = extraFiles
        if (hasPlaced) record.extrasPlacedAt = Date.now()
        else if (areExtrasUnsure) delete record.extrasPlacedAt
      } finally {
        await rm(workDir, { recursive: true, force: true })
      }
    }
  } finally {
    await writeJsonAtomic(recordPath, record)
  }
  // Again at the end: a game opened halfway through has only part of them.
  if (dropped.length + missing.length > 0) await writeFile(join(gameDir, MODS_CHANGED_FILE), '')
  // A first install has no open game to reopen.
  return hadMods && dropped.length + missing.length > 0
}

/** The server gets the same mods and settings, minus the mods that only change a player's screen. */
export async function copyModsToServer(pack: ModPack, gameDir: string, serverDir: string, signal: AbortSignal): Promise<void> {
  assertSafePack(pack)
  const serverMods = join(serverDir, MODS_FOLDER)
  await rm(serverMods, { recursive: true, force: true })
  await mkdir(serverMods, { recursive: true })
  const playerMods = join(gameDir, MODS_FOLDER)
  const rejected = await readRejectedMods(serverDir)
  for (const name of await pickServerModsCached(serverDir, pack.files, jarEntryReader(playerMods), rejected)) {
    signal.throwIfAborted()
    await linkOrCopy(join(playerMods, name), join(serverMods, name))
  }
  for (const folder of (await findPackFolders(gameDir)).filter(isForServer)) {
    const source = join(gameDir, folder)
    await copyChangedFiles(source, join(serverDir, folder), signal)
  }
}
