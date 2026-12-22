import { cp, link, lstat, mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModDownload, ModFile, ModPack, StoredRepo } from '../../shared/contract'
import { isDriveCredentials, type StorageCredentials } from '../group-storage/open-group-storage'
import { downloadVerified, hashFile, type ProgressListener } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { copyFileAtomic, startsZeroed, pathExists, writeJsonAtomic, readOwnJson } from '../storage/stored-file'
import { copyChangedFiles } from '../storage/copy-changed'
import type { FindLocalMod } from './local-mod-finder'
import { listArchiveFiles } from './pack-archive'
import { placeExtras, removeExtra, type ShippedExtras } from './place-extras'
import { EXTRA_FOLDERS, MODS_CHANGED_FILE, MODS_FOLDER, PLAYER_FOLDERS } from './pack-folders'
import { readRejectedMods } from './server-crash'
import { jarEntryReader } from './server-mods'
import { pickServerModsCached } from './server-mods-cache'

const RECORD_FILE = 'glub-glub-mods.json'
const EXTRAS_ARCHIVE = 'glub-glub-extras.zip'
const JAR_NAME_PATTERN = /^[^\\/:*?"<>|.][^\\/:*?"<>|]*\.jar$/i
const SHA1_PATTERN = /^[\da-f]{40}$/i
const INVALID_PACK_MESSAGE = 'Lista de mods inválida'

interface InstalledMods {
  jars: Record<string, string>
  modified?: Record<string, number>
  extras?: string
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
export function assertSafePack({ files, extras }: ModPack): void {
  const downloads: ModDownload[] = extras ? [...files, extras] : files
  const isSafe =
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

const PACK_FOLDERS = [...EXTRA_FOLDERS, ...PLAYER_FOLDERS]

/** Only files inside the pack's own folders are touched, whatever the record says. */
async function removeDroppedExtras(gameDir: string, previous: string[], current: string[]): Promise<void> {
  const kept = new Set(current)
  const isInPackFolder = (file: string): boolean => !/[\\:]/.test(file) && !file.split('/').some((part) => !part || /^[. ]+$/.test(part)) && PACK_FOLDERS.some((folder) => file.startsWith(`${folder}/`))
  for (const file of previous.filter((old) => !kept.has(old) && isInPackFolder(old))) await removeExtra(gameDir, file)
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
  findLocal: FindLocalMod
): Promise<boolean> {
  assertSafePack(pack)
  const modsDir = join(gameDir, MODS_FOLDER)
  const recordPath = join(gameDir, RECORD_FILE)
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
  const extras = pack.extras && pack.extras.sha1 !== record.extras ? pack.extras : undefined
  if (dropped.length + missing.length > 0) await writeFile(join(gameDir, MODS_CHANGED_FILE), '')
  const totalBytes = missing.reduce((sum, file) => sum + file.size, extras?.size ?? 0)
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
    if (extras) {
      const archive = join(gameDir, EXTRAS_ARCHIVE)
      await download(extras, archive, signal)
      doneBytes += extras.size
      onProgress({ doneBytes, totalBytes })
      const extraFiles = await listArchiveFiles(archive)
      await removeDroppedExtras(gameDir, record.extraFiles ?? [], extraFiles)
      const shipped = record.shippedExtras ?? (record.extras ? undefined : {})
      record.shippedExtras = await placeExtras(archive, gameDir, shipped, signal)
      await rm(archive, { force: true })
      record.extras = extras.sha1
      record.extraFiles = extraFiles
    }
  } finally {
    await writeJsonAtomic(recordPath, record)
  }
  // Again at the end: a game opened halfway through has only part of them.
  if (dropped.length + missing.length > 0) await writeFile(join(gameDir, MODS_CHANGED_FILE), '')
  // A first install has no open game to reopen.
  return hadMods && dropped.length + missing.length > 0
}

const LINK_UNSUPPORTED_CODES = new Set(['EPERM', 'EXDEV', 'ENOTSUP', 'EMLINK'])

/** One file under two names, so the server's mods take no space. A disk that cannot link gets a copy. */
async function linkOrCopy(source: string, target: string): Promise<void> {
  try {
    await link(source, target)
  } catch (error) {
    if (!LINK_UNSUPPORTED_CODES.has((error as NodeJS.ErrnoException).code ?? '')) throw error
    await cp(source, target)
  }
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
  for (const folder of EXTRA_FOLDERS) {
    const source = join(gameDir, folder)
    if (await pathExists(source)) await copyChangedFiles(source, join(serverDir, folder), signal)
  }
}
