import type { PatchHistory, StoredBlob } from '../group-storage/group-storage'
import { hasStatus, type GitHubClient } from './client'
import { downloadBlob, readBranchHead, readCommitTree } from './git-data'
import { HttpStatus } from './http-status'

/** Beside the world, so a version of the app that does not know it goes on as always. */
export const PATCH_BRANCH = 'patches'
// How many sessions behind someone may be and still download only what changed.
const MAX_STEPS = 6
const SHA_LENGTH = 40

export interface PatchBranch {
  commit?: string
  /** Each named after the version it makes and the one it starts from. */
  patches: Map<string, StoredBlob>
}

export const patchName = (to: string, from: string): string => `${to}-${from}`

export async function readPatchBranch(client: GitHubClient, signal: AbortSignal): Promise<PatchBranch> {
  const commit = await readBranchHead(client, PATCH_BRANCH, signal)
  return commit ? { commit, patches: (await readCommitTree(client, commit, signal)).blobs } : { patches: new Map() }
}

const byTarget = (names: Iterable<string>): Map<string, string> => new Map([...names].map((name) => [name.slice(0, SHA_LENGTH), name]))

/** The patches that lead to a file of this version, a few steps back; the others would only fill the repository. */
export function keepUsefulPatches(patches: Map<string, string>, version: Iterable<string>): Map<string, string> {
  const names = byTarget(patches.keys())
  const kept = new Map<string, string>()
  for (const sha of version) {
    let name = names.get(sha)
    for (let step = 0; step < MAX_STEPS && name && !kept.has(name); step++) {
      kept.set(name, patches.get(name)!)
      name = names.get(name.slice(SHA_LENGTH + 1))
    }
  }
  return kept
}

/** Asked by the branch's name, which spares a request: here it does not matter which commit answers. */
async function readPatches(client: GitHubClient, signal: AbortSignal): Promise<Map<string, StoredBlob>> {
  try {
    return (await readCommitTree(client, PATCH_BRANCH, signal)).blobs
  } catch (error) {
    if (hasStatus(error, HttpStatus.notFound)) return new Map()
    throw error
  }
}

export async function readPatchHistory(client: GitHubClient, signal: AbortSignal): Promise<PatchHistory> {
  const patches = await readPatches(client, signal)
  const names = byTarget(patches.keys())
  return function* ({ sha }) {
    for (let step = 0, name = names.get(sha); step < MAX_STEPS && name; step++) {
      const patch = patches.get(name)!
      const from = name.slice(SHA_LENGTH + 1)
      yield { from, size: patch.size, read: (signal) => downloadBlob(client, patch.sha, signal) }
      name = names.get(from)
    }
  }
}
