import { applyPatch } from '../git-pack/world-patch'
import { gitBlobSha } from '../github/git-blob-sha'
import type { GroupStorage, PatchHistory, PatchStep, SnapshotFiles, StoredBlob } from '../group-storage/group-storage'
import { totalSize } from './transfer-progress'

// Below this the per-file requests cost less than building the archive; above the size cap the archive carries too much.
const MIN_SNAPSHOT_FILES = 24
const MAX_SNAPSHOT_BYTES = 300 * 1024 * 1024

export interface StoredVersion {
  commit?: string
  blobs: Map<string, StoredBlob>
}

export interface WantedBlob {
  path: string
  blob: StoredBlob
  /** What this PC has under that path, which may only lack a few pieces. */
  local?: { sha: string; read(): Promise<Buffer> }
}

export interface BlobReader {
  read(wanted: WantedBlob, signal: AbortSignal): Promise<Buffer>
  dispose(): Promise<void>
}

async function downloadArchive(storage: GroupStorage, { commit, blobs }: StoredVersion, wantedCount: number, signal: AbortSignal): Promise<SnapshotFiles | undefined> {
  if (!storage.downloadSnapshot || !commit || wantedCount < MIN_SNAPSHOT_FILES || totalSize([...blobs.values()]) > MAX_SNAPSHOT_BYTES) return undefined
  try {
    return await storage.downloadSnapshot(commit, signal)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Arquivo único do mundo não baixado, baixando arquivo por arquivo', error)
    return undefined
  }
}

/** Undefined when there is none, or it cannot be read: then every file is downloaded whole. */
export async function readHistory(storage: GroupStorage, signal: AbortSignal): Promise<PatchHistory | undefined> {
  try {
    return await storage.readPatchHistory?.(signal)
  } catch (error) {
    if (!signal.aborted) console.warn('Remendos do mundo não lidos, baixando inteiro', error)
    return undefined
  }
}

/** The patches from what this PC has to what it wants, oldest first; undefined when the whole file is smaller. */
function findPatches({ blob, local }: WantedBlob, history: PatchHistory | undefined): PatchStep[] | undefined {
  if (!history || !local) return undefined
  const steps: PatchStep[] = []
  for (const step of history(blob)) {
    steps.unshift(step)
    if (totalSize(steps) >= blob.size) return undefined
    if (step.from === local.sha) return steps
  }
  return undefined
}

async function readPatched({ path, blob, local }: WantedBlob, steps: PatchStep[], signal: AbortSignal): Promise<Buffer | undefined> {
  try {
    const patches = await Promise.all(steps.map((step) => step.read(signal)))
    const content = patches.reduce(applyPatch, await local!.read())
    if (gitBlobSha(content) === blob.sha) return content
    console.warn('Remendo não bateu, baixando inteiro', path)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Remendo não aplicado, baixando inteiro', path, error)
  }
  return undefined
}

/** Only what changed when there is a patch for it, one archive for many files, and each on its own for the rest. */
export async function openBlobReader(storage: GroupStorage, version: StoredVersion, wanted: WantedBlob[], signal: AbortSignal, history?: PatchHistory): Promise<BlobReader> {
  const patches = new Map(wanted.flatMap((entry) => {
    const steps = findPatches(entry, history)
    return steps ? [[entry.path, steps] as const] : []
  }))
  const archive = await downloadArchive(storage, version, wanted.length - patches.size, signal)
  return {
    read: async (entry, taskSignal) => {
      const steps = patches.get(entry.path)
      const patched = steps && (await readPatched(entry, steps, taskSignal))
      return patched ?? (await archive?.read(entry.path, entry.blob.sha)) ?? storage.downloadBlob(entry.blob, taskSignal)
    },
    dispose: async () => archive?.dispose()
  }
}
