import { mkdtemp, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { gitBlobSha } from '../github/git-blob-sha'
import { HashCache } from './hash-cache'
import { diskFile, type LocalFile } from './local-files'

const fileWith = (text: string, mtimeMs: number): LocalFile => {
  const content = Buffer.from(text)
  return { size: content.length, mtimeMs, read: async () => content }
}

describe('HashCache', () => {
  it('does not treat bytes from an interrupted transfer as synchronized', async () => {
    const cache = new HashCache()
    const path = 'world/level.dat'
    const original = fileWith('before', 1)
    const changed = fileWith('after', 2)
    await cache.resolve(path, original)
    await cache.fork().resolve(path, changed)
    expect(await cache.isUnchanged(new Map([[path, changed]]))).toBe(false)
    expect(await cache.isUnchanged(new Map([[path, original]]))).toBe(true)
  })

  it('tells a singleplayer edit from a touch that kept the content', async () => {
    const cache = new HashCache()
    cache.remember('world/level.dat', fileWith('mundo', 1), gitBlobSha(Buffer.from('mundo')))
    expect(await cache.isUnchanged(new Map([['world/level.dat', fileWith('mundo', 2)]]))).toBe(true)
    expect(await cache.isUnchanged(new Map([['world/level.dat', fileWith('MUNDO', 3)]]))).toBe(false)
    expect(await cache.isUnchanged(new Map())).toBe(false)
    const added = new Map([['world/level.dat', fileWith('mundo', 2)], ['world/stats/a.json', fileWith('{}', 2)]])
    expect(await cache.isUnchanged(added)).toBe(false)
  })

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
