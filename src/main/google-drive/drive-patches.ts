import { promisify } from 'node:util'
import { inflate } from 'node:zlib'
import { compress } from '../git-pack/compress'
import { compareSectors } from '../git-pack/sector-delta'
import { applyPatch, encodePatch } from '../git-pack/world-patch'
import type { BulkFile, StoredPatch } from '../group-storage/group-storage'
import { totalSize } from '../sync/transfer-progress'
import { driveDownloadUrl } from './drive-files'
import type { GoogleClient } from './google-client'

const inflateAsync = promisify(inflate)
// Whoever has nothing downloads the file and every patch, so they stop growing here and the file goes whole again.
const MAX_PATCHES = 8
const MAX_PATCHED_SHARE = 0.5

/** Undefined when the file is better sent whole. */
export async function encodeDrivePatch({ base }: BulkFile, content: Buffer): Promise<Buffer | undefined> {
  if (!base) return undefined
  const { patches = [] } = base.blob
  if (patches.length >= MAX_PATCHES) return undefined
  const patch = await compress(encodePatch(content, compareSectors(content, base.sectors)).content)
  return totalSize(patches) + patch.length < content.length * MAX_PATCHED_SHARE ? patch : undefined
}

export const readDrivePatch = async (client: GoogleClient, { fileId }: StoredPatch, signal?: AbortSignal): Promise<Buffer> =>
  inflateAsync(await client.requestBytes(driveDownloadUrl(fileId), { signal }))

export async function applyDrivePatches(client: GoogleClient, content: Buffer, patches: StoredPatch[], signal?: AbortSignal): Promise<Buffer> {
  const contents = await Promise.all(patches.map((patch) => readDrivePatch(client, patch, signal)))
  return contents.reduce(applyPatch, content)
}
