import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { TransferProgress } from '../../shared/contract'
import { createOrphanCommit, createTree, downloadBlob, forceBranchTo, readBranchTree, uploadBlob, type TreeChange } from '../github/git-data'
import { GitHubClient } from '../github/github-client'
import { WORLD_BRANCH } from '../group/repo-layout'
import { listLocalFiles, type FileSet } from './local-files'
import { isIgnoredPath, PARTIAL_DOWNLOAD_SUFFIX } from './sync-paths'
import { diffTrees } from './tree-diff'

const TRANSFER_CONCURRENCY = 6

export type ProgressListener = (progress: TransferProgress) => void

async function runLimited<T>(items: T[], task: (item: T) => Promise<void>): Promise<void> {
  let nextIndex = 0
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) await task(items[nextIndex++])
  }
  await Promise.all(Array.from({ length: Math.min(TRANSFER_CONCURRENCY, items.length) }, worker))
}

function trackProgress(totalBytes: number, onProgress: ProgressListener): (bytes: number) => void {
  let doneBytes = 0
  onProgress({ doneBytes, totalBytes })
  return (bytes) => {
    doneBytes += bytes
    onProgress({ doneBytes, totalBytes })
  }
}

async function writeFileAtomic(target: string, content: Buffer): Promise<void> {
  const partialPath = target + PARTIAL_DOWNLOAD_SUFFIX
  await mkdir(dirname(target), { recursive: true })
  await writeFile(partialPath, content)
  await rename(partialPath, target)
}

export async function pullWorld(
  client: GitHubClient,
  serverDir: string,
  onProgress: ProgressListener,
  signal?: AbortSignal
): Promise<void> {
  const remote = await readBranchTree(client, WORLD_BRANCH)
  const remoteBlobs = new Map([...remote.blobs].filter(([path]) => !isIgnoredPath(path)))
  const { changed, removed } = diffTrees(remoteBlobs, await listLocalFiles(serverDir))
  const blobOf = (path: string) => remoteBlobs.get(path)!
  const addDone = trackProgress(
    changed.reduce((sum, path) => sum + blobOf(path).size, 0),
    onProgress
  )
  await runLimited(changed, async (path) => {
    signal?.throwIfAborted()
    const blob = blobOf(path)
    await writeFileAtomic(join(serverDir, path), await downloadBlob(client, blob.sha))
    addDone(blob.size)
  })
  signal?.throwIfAborted()
  await Promise.all(removed.map((path) => rm(join(serverDir, path), { force: true })))
}

/** Replaces the world branch with `files` in a single parentless commit, uploading only what changed. */
export async function pushFiles(
  client: GitHubClient,
  files: FileSet,
  message: string,
  onProgress: ProgressListener = () => {}
): Promise<void> {
  const remote = await readBranchTree(client, WORLD_BRANCH)
  const { changed, removed } = diffTrees(files, remote.blobs)
  if (changed.length === 0 && removed.length === 0) return
  const fileOf = (path: string) => files.get(path)!
  const addDone = trackProgress(
    changed.reduce((sum, path) => sum + fileOf(path).size, 0),
    onProgress
  )
  const changes: TreeChange[] = removed.map((path) => ({ path, sha: null }))
  await runLimited(changed, async (path) => {
    const file = fileOf(path)
    changes.push({ path, sha: await uploadBlob(client, await file.read()) })
    addDone(file.size)
  })
  const treeSha = await createTree(client, changes, remote.treeSha)
  await forceBranchTo(client, WORLD_BRANCH, await createOrphanCommit(client, treeSha, message))
}
