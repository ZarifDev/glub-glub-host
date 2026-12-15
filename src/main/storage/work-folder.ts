import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const WORK_MARKER = '.glub-glub-work'

export async function makeWorkFolder(kind: string, root = tmpdir()): Promise<string> {
  const dir = await mkdtemp(join(root, 'glub-glub-' + kind + '-'))
  await writeFile(join(dir, WORK_MARKER), '', { flag: 'wx' })
  return dir
}
