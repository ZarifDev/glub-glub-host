import { mkdtemp, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gitBlobSha } from '../github/git-blob-sha'
import { HashCache } from './hash-cache'
import { diskFile } from './local-files'

describe('HashCache', () => {
  it('does not read a file whose size and mtime are unchanged', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'hash-cache-')), 'r.0.0.mca')
    await writeFile(path, 'antes')
    const { size, mtime, mtimeMs } = await stat(path)
    const cache = new HashCache()
    const first = await cache.resolve('world/r.0.0.mca', diskFile(path, size, mtimeMs))
    expect(first).toEqual({ sha: gitBlobSha(Buffer.from('antes')), content: Buffer.from('antes') })

    await writeFile(path, 'depoi')
    await utimes(path, mtime, mtime)
    const again = await cache.resolve('world/r.0.0.mca', diskFile(path, size, mtimeMs))
    expect(again).toEqual({ sha: first.sha })

    const touched = await stat(path)
    expect((await cache.resolve('world/r.0.0.mca', diskFile(path, touched.size, touched.mtimeMs + 1))).sha).toBe(
      gitBlobSha(Buffer.from('depoi'))
    )
  })
})
