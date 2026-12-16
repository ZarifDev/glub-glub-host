import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { makeWorkFolder } from '../storage/work-folder'
import { unzipInto } from '../mods/pack-archive'
import type { GitHubClient } from './client'
import { gitBlobSha } from './git-blob-sha'

const ARCHIVE_FILE = 'snapshot.tar.gz'
const EXTRACTED_FOLDER = 'files'

export interface SnapshotFiles {
  /** The file's bytes, only when they are exactly the blob asked for; undefined otherwise. */
  read(repoPath: string, blobSha: string): Promise<Buffer | undefined>
  dispose(): Promise<void>
}

/**
 * One request for the whole commit instead of one per file. A file the archive lacks or holds differently is
 * simply not answered here, so the caller fetches it on its own.
 */
export async function downloadSnapshot(client: GitHubClient, commit: string, signal: AbortSignal): Promise<SnapshotFiles> {
  const folder = await makeWorkFolder('snapshot')
  const dispose = (): Promise<void> => rm(folder, { recursive: true, force: true })
  try {
    const archive = join(folder, ARCHIVE_FILE)
    await writeFile(archive, await client.requestArchive(`/tarball/${commit}`, { signal }))
    const extracted = join(folder, EXTRACTED_FOLDER)
    await unzipInto(archive, extracted)
    await rm(archive).catch((error) => console.warn('Arquivo compactado mantido até o fim da sincronização', error))
    // GitHub wraps the files in one folder named after the repository and commit.
    const [root] = await readdir(extracted)
    const readFrom = (repoPath: string): Promise<Buffer | undefined> =>
      readFile(join(extracted, root, ...repoPath.split('/'))).catch(() => undefined)
    return {
      read: async (repoPath, blobSha) => {
        const content = await readFrom(repoPath)
        return content && gitBlobSha(content) === blobSha ? content : undefined
      },
      dispose
    }
  } catch (error) {
    await dispose()
    throw error
  }
}
