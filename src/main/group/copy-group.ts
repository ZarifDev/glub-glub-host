import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModDownload, ModPack } from '../../shared/contract'
import { gitBlobSha } from '../github/git-blob-sha'
import { assertHead, type FileChange, type GroupStorage, type StoredBlob } from '../group-storage/group-storage'
import { openGroupStorage, prepareLock } from '../group-storage/open-group-storage'
import { extrasDownloads, moveExtras } from '../mods/pack-extras'
import { isGroupAsset, requestFor, type ModAccess } from '../mods/install-mods'
import { downloadVerified, type ProgressListener } from '../setup/download-file'
import { runConcurrently } from '../storage/run-concurrently'
import { makeWorkFolder } from '../storage/work-folder'
import { openBlobReader, type StoredVersion } from '../sync/blob-reader'
import { totalSize, trackProgress } from '../sync/transfer-progress'
import { BACKUP_BRANCH_PREFIX } from './backup-branches'
import { encodeGroupSettings, requireGroupSettings, writeGroupSettings } from './group-settings'
import { SETTINGS_FILE, WORLD_BRANCH } from './repo-layout'

const COPY_COMMIT_MESSAGE = 'Mundo copiado'
const COPIED_DIFFERENTLY_MESSAGE = 'A cópia do mundo saiu diferente'
const EMPTY_GROUP_MESSAGE = 'Servidor sem configuração'

export interface GroupCopyRequest {
  from: ModAccess
  to: ModAccess
  onProgress: ProgressListener
  signal: AbortSignal
}

interface CopyRun {
  source: GroupStorage
  target: GroupStorage
  /** Everything is counted twice: on the way there and when it is read back. */
  addDone(bytes: number): void
  /** Contents that arrived, or were there from a try that was cut. */
  copied: Set<string>
  signal: AbortSignal
}

interface StoredBranch extends StoredVersion {
  branch: string
  commit: string
}

async function readBranch(storage: GroupStorage, branch: string, signal: AbortSignal): Promise<StoredBranch> {
  const commit = await storage.readHead(branch, signal)
  if (!commit) throw new Error(EMPTY_GROUP_MESSAGE)
  return { branch, commit, blobs: (await storage.readSnapshot(commit, signal)).blobs }
}

/** One path for each different content, which is all that has to travel. */
const contentsOf = (blobs: Map<string, StoredBlob>, known: { has(sha: string): boolean }): [string, StoredBlob][] => [
  ...new Map([...blobs].filter(([, { sha }]) => !known.has(sha)).map((entry) => [entry[1].sha, entry] as const)).values()
]

/** The mods no site has live in the group's own storage, so they go along and the list points at the new address. */
async function copyMods(pack: ModPack, { from, to }: GroupCopyRequest, { target, addDone, signal }: CopyRun): Promise<ModPack> {
  const store = await target.openAssetStore(signal)
  const workDir = await makeWorkFolder('move')
  const copy = async <Download extends ModDownload>(asset: Download, extension: string): Promise<Download> => {
    if (!isGroupAsset(asset.url, from)) return asset
    const path = join(workDir, asset.sha1)
    const download = async (url: string, access: ModAccess): Promise<void> => {
      await downloadVerified(await requestFor(url, access), path, { algorithm: 'sha1', digest: asset.sha1 }, () => undefined, signal)
      addDone(asset.size)
    }
    await download(asset.url, from)
    const url = await store.put(asset.sha1 + extension, () => readFile(path))
    await download(url, to)
    await rm(path)
    return { ...asset, url }
  }
  try {
    const files = []
    for (const file of pack.files) files.push(await copy(file, '.jar'))
    return { ...pack, files, ...(await moveExtras(pack, copy)) }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** What needs no upload counts at once; the rest does as it goes up. */
function countCopied({ blobs }: StoredVersion, { copied, addDone }: CopyRun, missing: [string, StoredBlob][] = []): void {
  const news = contentsOf(blobs, copied).map(([, blob]) => blob)
  addDone(totalSize(news) - totalSize(missing.map(([, blob]) => blob)))
  for (const { sha } of news) copied.add(sha)
}

/** Leaves the target's world branch with exactly these files, on top of `base`. */
async function copyVersion(version: StoredVersion, base: string, stored: Map<string, StoredBlob>, run: CopyRun): Promise<string> {
  const { source, target, addDone, signal } = run
  const held = (await target.readSnapshot(base, signal)).blobs
  for (const blob of held.values()) stored.set(blob.sha, blob)
  const missing = contentsOf(version.blobs, stored)
  countCopied(version, run, missing)
  const reader = await openBlobReader(source, version, missing.map(([path, blob]) => ({ path, blob })), signal)
  try {
    const files = missing.map(([path, blob]) => ({ path, sha: blob.sha, size: blob.size, read: () => reader.read({ path, blob }, signal) }))
    const uploaded = await target.uploadFiles({ files, baseCommit: base, signal, onRateLimitWait: () => undefined, onStored: ({ size }) => addDone(size) })
    for (const { blob } of uploaded) if (blob) stored.set(blob.sha, blob)
  } finally {
    await reader.dispose()
  }
  const changes: FileChange[] = [...held.keys()].filter((path) => !version.blobs.has(path)).map((path) => ({ path, blob: null }))
  for (const [path, { sha }] of version.blobs) {
    if (held.get(path)?.sha === sha) continue
    const blob = stored.get(sha)
    if (!blob) throw new Error(COPIED_DIFFERENTLY_MESSAGE)
    changes.push({ path, blob })
  }
  if (changes.length === 0) return base
  return target.commit({ branch: WORLD_BRANCH, baseCommit: base, changes, message: COPY_COMMIT_MESSAGE, signal })
}

/** Every byte is read back: the old place is only left for one that is known to be whole. */
async function assertCopied(version: StoredVersion, copied: StoredBranch, checked: Set<string>, { target, addDone, signal }: CopyRun): Promise<void> {
  const isSameList = copied.blobs.size === version.blobs.size && [...version.blobs].every(([path, { sha }]) => copied.blobs.get(path)?.sha === sha)
  if (!isSameList) throw new Error(COPIED_DIFFERENTLY_MESSAGE)
  const unchecked = contentsOf(copied.blobs, checked)
  const reader = await openBlobReader(target, copied, unchecked.map(([path, blob]) => ({ path, blob })), signal)
  try {
    await runConcurrently(
      unchecked,
      async ([path, blob], taskSignal) => {
        if (gitBlobSha(await reader.read({ path, blob }, taskSignal)) !== blob.sha) throw new Error(COPIED_DIFFERENTLY_MESSAGE)
        checked.add(blob.sha)
        addDone(blob.size)
      },
      signal
    )
  } finally {
    await reader.dispose()
  }
}

/**
 * Copies the world, its backups, the mods and the settings to a place nobody uses yet, and checks it all there.
 * Run again after a cut, it goes on from what the target already has. Answers with the version copied.
 */
export async function copyGroup(request: GroupCopyRequest): Promise<string> {
  const { from, to, onProgress, signal } = request
  const source = openGroupStorage(from.repo, from.credentials)
  const target = openGroupStorage(to.repo, to.credentials)
  // These name logins of the old place, which are nobody in the new one.
  const { operators: _operators, mods, ...settings } = await requireGroupSettings(source, signal)
  const world = await readBranch(source, WORLD_BRANCH, signal)
  const backups: StoredBranch[] = []
  for (const branch of await source.listBranches(BACKUP_BRANCH_PREFIX, signal)) backups.push(await readBranch(source, branch, signal))

  // The settings change on the way, so the old ones do not travel.
  world.blobs.delete(SETTINGS_FILE)
  const contents = new Map([...backups, world].flatMap(({ blobs }) => [...blobs.values()].map((blob) => [blob.sha, blob] as const)))
  const assets = mods ? [...mods.files, ...extrasDownloads(mods)].filter(({ url }) => isGroupAsset(url, from)) : []
  const totalBytes = 2 * (totalSize([...contents.values()]) + totalSize(assets))
  const run: CopyRun = { source, target, addDone: trackProgress(totalBytes, onProgress), copied: new Set(), signal }

  const settingsContent = encodeGroupSettings({ ...settings, mods: mods && assets.length > 0 ? await copyMods(mods, request, run) : mods })
  let commit = await writeGroupSettings(target, settingsContent)
  await prepareLock(target, to.credentials, settingsContent, signal)

  const stored = new Map<string, StoredBlob>()
  const earlierBackups = new Set(await target.listBranches(BACKUP_BRANCH_PREFIX, signal))
  for (const backup of backups) {
    if (earlierBackups.has(backup.branch)) {
      countCopied(backup, run)
      continue
    }
    commit = await copyVersion(backup, commit, stored, run)
    await target.createBranch(backup.branch, commit, signal)
  }
  const settingsBlob = { sha: gitBlobSha(settingsContent), size: settingsContent.length }
  const movedWorld = { ...world, blobs: world.blobs.set(SETTINGS_FILE, settingsBlob) }
  commit = await copyVersion(movedWorld, commit, stored, run)

  const checked = new Set<string>()
  await assertHead(target, WORLD_BRANCH, commit, signal)
  await assertCopied(movedWorld, await readBranch(target, WORLD_BRANCH, signal), checked, run)
  for (const backup of backups) await assertCopied(backup, await readBranch(target, backup.branch, signal), checked, run)
  return world.commit
}
