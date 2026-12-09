import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { diskFile, type LocalFiles } from './local-files'

/**
 * Copies files out of the live server folder so saving can resume before the slow upload.
 * Copies keep the original size and mtime: the hash cache stays keyed to the server's file.
 */
export async function stageFiles(files: LocalFiles, stagingDir: string): Promise<LocalFiles> {
  await rm(stagingDir, { recursive: true, force: true })
  const staged: LocalFiles = new Map()
  for (const [repoPath, file] of files) {
    const target = join(stagingDir, ...repoPath.split('/'))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.read())
    staged.set(repoPath, diskFile(target, file.size, file.mtimeMs))
  }
  return staged
}
