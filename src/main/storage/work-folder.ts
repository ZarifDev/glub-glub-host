import { mkdtemp, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const WORK_MARKER = '.glub-glub-work'
export const MIN_AGE_MS = 24 * 60 * 60_000

export async function makeWorkFolder(kind: string, root = tmpdir()): Promise<string> {
  const dir = await mkdtemp(join(root, 'glub-glub-' + kind + '-'))
  try {
    await writeFile(join(dir, WORK_MARKER), '', { flag: 'wx' })
  } catch (error) {
    await rmdir(dir).catch((failure) => console.warn('Pasta temporária mantida', failure))
    throw error
  }
  return dir
}
