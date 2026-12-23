import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { runConcurrently } from '../storage/run-concurrently'
import { diskFile, type LocalFiles } from './local-files'
import { totalSize } from './transfer-progress'

// A session changes less than this: kept in memory, it is not written to the disk only to be read back.
const MAX_MEMORY_BYTES = 256 * 1024 * 1024

/**
 * Copies files out of the live server folder so saving can resume before the slow upload.
 * Copies keep the original size and mtime: the hash cache stays keyed to the server's file.
 */
export async function stageFiles(files: LocalFiles, stagingDir: string, signal: AbortSignal): Promise<LocalFiles> {
  await rm(stagingDir, { recursive: true, force: true })
  const staged: LocalFiles = new Map()
  const isInMemory = totalSize([...files.values()]) <= MAX_MEMORY_BYTES
  // Saving stays off while this runs, so the files are copied several at a time.
  await runConcurrently(
    [...files],
    async ([repoPath, file]) => {
      const content = await file.read()
      if (isInMemory) {
        staged.set(repoPath, { ...file, read: async () => content })
        return
      }
      const target = join(stagingDir, ...repoPath.split('/'))
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content)
      staged.set(repoPath, diskFile(target, file.size, file.mtimeMs))
    },
    signal
  )
  return staged
}
