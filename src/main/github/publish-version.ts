import { randomUUID } from 'node:crypto'
import { buildTrees, encodeCommit, hashObject } from '../git-pack/git-objects'
import { compareSectors, encodeSectorDelta } from '../git-pack/sector-delta'
import { encodePatch } from '../git-pack/world-patch'
import { BranchMovedError, type BulkFile, type PublishRequest } from '../group-storage/group-storage'
import { splitIntoBatches } from '../storage/split-batches'
import { deleteLeftoverBranches, TEMP_BRANCH_PREFIX } from './bulk-upload'
import type { GitHubClient } from './client'
import { deleteBranch, readBranchHead } from './git-data'
import { pushPack, type BranchUpdate, type PackEntry } from './git-push'
import { keepUsefulPatches, PATCH_BRANCH, patchName, readPatchBranch, type PatchBranch } from './patch-branch'

const AUTHOR_EMAIL = 'glub-glub-host@users.noreply.github.com'
const UPLOAD_MESSAGE = 'Arquivos do mundo'
const PATCHES_MESSAGE = 'Remendos do mundo'
// A cut request starts over, so a whole world goes in parts of this size.
const PART_LIMITS = { maxBytes: 256 * 1024 * 1024 }
// The changes wait in memory until all of them are known; past this, the rest of the files go whole.
const MAX_CHANGES_BYTES = 256 * 1024 * 1024
// Past this share of the file, the whole of it is simpler for everyone.
const MAX_CHANGED_SHARE = 0.8

/** A file told by what changed since the version GitHub has. */
interface ChangedFile {
  file: BulkFile
  baseSha: string
  delta: Buffer
  patch: { sha: string; deltaOverTarget: Buffer }
}

/** One version of a branch: its commit, and what git needs to have it. */
interface EncodedVersion {
  commit: string
  objects: PackEntry[]
}

type EncodeVersion = (shas: Map<string, string>, message: string) => EncodedVersion

async function describeChange(file: BulkFile): Promise<ChangedFile | undefined> {
  if (!file.base) return undefined
  const content = await file.read()
  const runs = compareSectors(content, file.base.sectors)
  const delta = encodeSectorDelta(content, file.base.sectors, runs)
  if (delta.length > content.length * MAX_CHANGED_SHARE) return undefined
  const patch = encodePatch(content, runs)
  return { file, baseSha: file.base.blob.sha, delta, patch: { sha: hashObject('blob', patch.content), deltaOverTarget: patch.deltaOverTarget } }
}

async function sortByChange(files: BulkFile[], signal: AbortSignal): Promise<{ changed: ChangedFile[]; whole: BulkFile[] }> {
  const changed: ChangedFile[] = []
  const whole: BulkFile[] = []
  let bytes = 0
  for (const file of files) {
    signal.throwIfAborted()
    const change = bytes < MAX_CHANGES_BYTES ? await describeChange(file) : undefined
    if (change) changed.push(change)
    else whole.push(file)
    bytes += change?.delta.length ?? 0
  }
  return { changed, whole }
}

const versionEncoder = (authorName: string, date: Date): EncodeVersion => (shas, message) => {
  const trees = buildTrees(shas)
  const commit = encodeCommit({ treeSha: trees.at(-1)!.sha, message, author: { name: authorName, email: AUTHOR_EMAIL, date } })
  return { commit: commit.sha, objects: [...trees.map(({ sha, content }): PackEntry => ({ sha, read: () => ({ type: 'tree', content }) })), { sha: commit.sha, read: () => ({ type: 'commit', content: commit.content }) }] }
}

const packChanges = (changed: ChangedFile[], onStored: (file: BulkFile) => void): PackEntry[] =>
  changed.flatMap(({ file, baseSha, delta, patch }): PackEntry[] => [
    { sha: file.sha, read: () => ({ type: 'delta', baseSha, content: delta }) },
    { sha: patch.sha, read: () => ({ type: 'delta', baseSha: file.sha, content: patch.deltaOverTarget }), onSent: () => onStored(file) }
  ])

const packWhole = (files: BulkFile[], onStored: (file: BulkFile) => void): PackEntry[] =>
  files.map((file) => ({ sha: file.sha, read: async () => ({ type: 'blob', content: await file.read() }), onSent: () => onStored(file) }))

/** The first parts of a large upload wait on a branch of their own; answers where it ended. */
async function pushFirstParts(client: GitHubClient, branch: string, parts: BulkFile[][], encode: EncodeVersion, { signal, onStored }: PublishRequest): Promise<string | undefined> {
  let head: string | undefined
  const sent = new Map<string, string>()
  for (const part of parts) {
    for (const { path, sha } of part) sent.set(path, sha)
    const { commit, objects } = encode(sent, UPLOAD_MESSAGE)
    await pushPack(client, [{ branch, from: head, to: commit }], [...packWhole(part, onStored), ...objects], signal)
    head = commit
  }
  return head
}

function versionShas({ base, removed, files }: PublishRequest): Map<string, string> {
  const shas = new Map([...base].map(([path, { sha }]) => [path, sha]))
  for (const path of removed) shas.delete(path)
  for (const { path, sha } of files) shas.set(path, sha)
  return shas
}

function encodePatches({ patches }: PatchBranch, changed: ChangedFile[], version: Map<string, string>, encode: EncodeVersion): EncodedVersion {
  const known = new Map([...patches].map(([name, { sha }]) => [name, sha]))
  for (const { file, baseSha, patch } of changed) known.set(patchName(file.sha, baseSha), patch.sha)
  return encode(keepUsefulPatches(known, version.values()), PATCHES_MESSAGE)
}

/** An answer lost on the way is settled by looking: the commit's name was known before it was sent. */
async function settleFailure(client: GitHubClient, { branch, baseCommit, signal }: PublishRequest, commit: string, error: unknown): Promise<void> {
  signal.throwIfAborted()
  const head = await readBranchHead(client, branch, signal)
  if (head === commit) return
  if (head !== baseCommit) throw new BranchMovedError()
  throw error
}

/** The patches only make downloads smaller: without them, everything still goes. */
async function readPatchesIfUseful(client: GitHubClient, { files, signal }: PublishRequest): Promise<PatchBranch | undefined> {
  if (!files.some(({ base }) => base)) return undefined
  try {
    return await readPatchBranch(client, signal)
  } catch (error) {
    if (!signal.aborted) console.warn('Remendos do mundo não lidos, enviando sem eles', error)
    return undefined
  }
}

/** Sends a version by what changed in it, along with patches that let the others download only that too. */
export async function publishVersion(client: GitHubClient, request: PublishRequest): Promise<string> {
  const { branch, baseCommit, files, message, authorName, signal, onStored } = request
  const [{ changed, whole }, patchBranch] = await Promise.all([sortByChange(files, signal), readPatchesIfUseful(client, request)])
  signal.throwIfAborted()
  const encode = versionEncoder(authorName, client.serverNow())
  const shas = versionShas(request)
  const version = encode(shas, message)
  const updates: BranchUpdate[] = [{ branch, from: baseCommit, to: version.commit }]
  const versions = [...version.objects]
  // Without its branch, the patch of each file is only one more object, which git drops by itself.
  if (patchBranch && changed.length > 0) {
    const patches = encodePatches(patchBranch, changed, shas, encode)
    updates.push({ branch: PATCH_BRANCH, from: patchBranch.commit, to: patches.commit })
    versions.push(...patches.objects)
  }
  const parts = splitIntoBatches(whole, PART_LIMITS)
  const lastPart = parts.pop() ?? []
  const tempBranch = TEMP_BRANCH_PREFIX + randomUUID()
  if (parts.length > 0) await deleteLeftoverBranches(client, signal)
  try {
    const tempHead = await pushFirstParts(client, tempBranch, parts, encode, request)
    if (tempHead) updates.push({ branch: tempBranch, from: tempHead, to: undefined })
    await pushPack(client, updates, [...packChanges(changed, onStored), ...packWhole(lastPart, onStored), ...versions], signal)
  } catch (error) {
    if (parts.length > 0) await deleteBranch(client, tempBranch, new AbortController().signal).catch((failure: unknown) => console.warn('Ramo temporário não apagado', failure))
    await settleFailure(client, request, version.commit, error)
  }
  return version.commit
}
