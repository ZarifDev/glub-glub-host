import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GitHubStorage } from '../github/github-storage'
import { BranchMovedError } from '../group-storage/group-storage'
import { HashCache } from './hash-cache'
import { inMemoryFile } from './local-files'
import { SectorMaps } from './sector-maps'
import { pushFiles } from './push-files'
import { WorldMissingError } from './world-errors'
import { WorldSync } from './world-sync'

const credentials = { token: 't', onUnauthorized: () => undefined }

afterEach(() => vi.unstubAllGlobals())

describe('pushFiles', () => {
  it('aborts without writing when the branch moved away from the base commit', async () => {
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        requests.push(`${init.method} ${url}`)
        return new Response(JSON.stringify({ object: { sha: 'commit-de-outro' } }))
      })
    )
    const push = pushFiles({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, credentials),
      files: new Map([['world/level.dat', inMemoryFile(Buffer.from('mundo novo'))]]),
      cache: new HashCache(),
      sectorMaps: new SectorMaps(),
      authorName: 'ana',
      baseCommit: 'commit-base',
      message: 'Mundo salvo',
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      signal: new AbortController().signal
    })
    await expect(push).rejects.toBeInstanceOf(BranchMovedError)
    expect(requests.every((request) => request.startsWith('GET'))).toBe(true)
  })
})

describe('pushFiles after a write', () => {
  it('rereads a stale head instead of giving up', async () => {
    let reads = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/git/ref/')) return new Response(JSON.stringify({ object: { sha: reads++ === 0 ? 'antigo' : 'base' } }))
        return new Response(JSON.stringify({ sha: 'arvore', truncated: false, tree: [] }))
      })
    )
    const push = pushFiles({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, credentials),
      files: new Map(),
      cache: new HashCache(),
      sectorMaps: new SectorMaps(),
      authorName: 'ana',
      baseCommit: 'base',
      message: 'Mundo salvo',
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      signal: new AbortController().signal
    })
    await expect(push).resolves.toBe('base')
  })
})

describe('WorldSync', () => {
  it('refuses to send when the local world folder lost its level.dat', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const serverDir = await mkdtemp(join(tmpdir(), 'servidor-'))
    const sync = new WorldSync({
      storage: new GitHubStorage({ owner: 'amigos', name: 'mundo' }, credentials),
      serverDir,
      playerName: 'ana',
      listener: { onProgress: () => undefined, onRateLimitWait: () => undefined },
      resolveWorldDir: async () => join(serverDir, 'mundo-sumiu'),
      readBackupLimit: async () => 1
    })
    await expect(sync.pushFinal(new AbortController().signal)).rejects.toBeInstanceOf(WorldMissingError)
    expect(fetch).not.toHaveBeenCalled()
  })
})
